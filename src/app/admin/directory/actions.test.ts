// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { createId } from "@paralleldrive/cuid2";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-admin-actions-"));
const client = createClient({
  url: `file:${path.join(tempDir, "actions.db").replaceAll("\\", "/")}`,
});
const testDb = drizzle({ client, schema, casing: "snake_case" });

const actor = { current: null as null | { userId: string; email: string } };

vi.mock("@/lib/db/client", () => ({ db: testDb }));
vi.mock("@/lib/auth/admin", () => ({
  getAdminActor: async () => actor.current,
  isAdminEmail: (email: string) =>
    ["root@example.com", "second-admin@example.com"].includes(email.toLowerCase()),
}));
vi.mock("@/lib/config/protected-orgs", () => ({
  isProtectedOrg: (id: string) => id === "org_protected",
  protectedOrgIds: () => new Set(["org_protected"]),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/storage/r2", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/storage/r2")>()),
  deleteOrgPrefix: async () => 0,
}));

const { adminDeleteUser } = await import("./actions");

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "src/lib/db/migrations" });
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // harmless
  }
});

async function seedUser(email: string) {
  const id = `user_${createId()}`;
  await testDb.insert(schema.user).values({ id, name: email.split("@")[0] ?? "u", email });
  return id;
}

async function exists(id: string) {
  return (await testDb.$count(schema.user, eq(schema.user.id, id))) === 1;
}

let rootId: string;
beforeEach(async () => {
  await testDb.delete(schema.user);
  rootId = await seedUser("root@example.com");
  actor.current = { userId: rootId, email: "root@example.com" };
});

describe("adminDeleteUser", () => {
  it("rejects non-admins", async () => {
    actor.current = null;
    const target = await seedUser(`t-${createId()}@example.com`);
    expect(await adminDeleteUser(target)).toEqual({ ok: false, error: "Not authorized." });
    expect(await exists(target)).toBe(true);
  });

  it("hard-deletes a normal user from the user table", async () => {
    const target = await seedUser(`t-${createId()}@example.com`);
    const res = await adminDeleteUser(target);
    expect(res.ok).toBe(true);
    expect(await exists(target)).toBe(false);
  });

  it("purges an existing deleted-*@deleted.invalid tombstone", async () => {
    const target = await seedUser(`t-${createId()}@example.com`);
    await testDb
      .update(schema.user)
      .set({ name: "Deleted user", email: `deleted-${target}@deleted.invalid` })
      .where(eq(schema.user.id, target));
    const res = await adminDeleteUser(target);
    expect(res.ok).toBe(true);
    expect(await exists(target)).toBe(false);
    expect(
      await testDb.$count(schema.user, eq(schema.user.email, `deleted-${target}@deleted.invalid`)),
    ).toBe(0);
  });

  it("refuses to delete your own admin account", async () => {
    await seedUser("second-admin@example.com");
    const res = await adminDeleteUser(rootId);
    expect(res).toMatchObject({ ok: false });
    expect(await exists(rootId)).toBe(true);
  });

  it("refuses to delete the last platform admin", async () => {
    const second = await seedUser("second-admin@example.com");
    actor.current = { userId: second, email: "second-admin@example.com" };
    // Two admins exist → deleting one is allowed.
    expect((await adminDeleteUser(rootId)).ok).toBe(true);
    // Now `second` is the last admin; another admin actor can't exist, but a
    // stale session of a removed admin must still not remove the last one.
    actor.current = { userId: rootId, email: "root@example.com" };
    const res = await adminDeleteUser(second);
    expect(res).toEqual({ ok: false, error: "Refusing to delete the last platform admin." });
    expect(await exists(second)).toBe(true);
  });

  it("refuses when the user owns a protected workspace", async () => {
    const target = await seedUser(`t-${createId()}@example.com`);
    await testDb
      .insert(schema.organization)
      .values({ id: "org_protected", name: "showcase", slug: "showcase" });
    await testDb.insert(schema.member).values({
      id: `m_${createId()}`,
      organizationId: "org_protected",
      userId: target,
      role: "owner",
    });
    const res = await adminDeleteUser(target);
    expect(res.ok).toBe(false);
    expect(await exists(target)).toBe(true);
  });
});
