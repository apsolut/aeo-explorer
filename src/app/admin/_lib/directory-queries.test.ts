// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-admin-directory-"));
const client = createClient({
  url: `file:${path.join(tempDir, "dir.db").replaceAll("\\", "/")}`,
});
const testDb = drizzle({ client, schema, casing: "snake_case" });

vi.mock("@/lib/db/client", () => ({ db: testDb }));
vi.stubEnv("ADMIN_EMAILS", "root@example.com");
vi.stubEnv("DEMO_PROTECTED_ORG_IDS", "org_showcase");

const { listDirectoryUsers, listDirectoryWorkspaces } = await import("./directory-queries");

const t0 = new Date("2026-01-01T00:00:00Z").getTime();

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "src/lib/db/migrations" });
  // 45 users: u00 is the platform admin, every 5th is unverified.
  for (let i = 0; i < 45; i++) {
    const n = String(i).padStart(2, "0");
    await testDb.insert(schema.user).values({
      id: `user_${n}`,
      name: i === 44 ? "Findme Person" : `Person ${n}`,
      email: i === 0 ? "Root@Example.com" : `person${n}@example.com`,
      emailVerified: i % 5 !== 0,
      createdAt: new Date(t0 + i * 60_000),
      updatedAt: new Date(t0),
    });
  }
  // 25 workspaces: org_00 = protected showcase; every 4th has no members.
  for (let i = 0; i < 25; i++) {
    const n = String(i).padStart(2, "0");
    await testDb.insert(schema.organization).values({
      id: i === 0 ? "org_showcase" : `org_${n}`,
      name: `Workspace ${n}`,
      slug: `workspace-${n}`,
      createdAt: new Date(t0 + i * 60_000),
    });
    if (i % 4 !== 0) {
      await testDb.insert(schema.member).values({
        id: `mem_${n}`,
        organizationId: `org_${n}`,
        userId: `user_${n}`,
        role: "owner",
        createdAt: new Date(t0),
      });
    }
  }
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // harmless
  }
});

describe("directory users pagination + filtering", () => {
  it("pages 20 at a time, newest first", async () => {
    const p1 = await listDirectoryUsers({ page: 1 });
    expect(p1.items).toHaveLength(20);
    expect(p1).toMatchObject({ total: 45, grandTotal: 45, page: 1, pageSize: 20, totalPages: 3 });
    expect(p1.items[0]?.id).toBe("user_44");
    const p3 = await listDirectoryUsers({ page: 3 });
    expect(p3.items).toHaveLength(5);
  });

  it("clamps out-of-range pages (e.g. after deleting the last row on a page)", async () => {
    const p = await listDirectoryUsers({ page: 99 });
    expect(p.page).toBe(3);
    expect(p.items.length).toBeGreaterThan(0);
  });

  it("searches name, email and id", async () => {
    expect((await listDirectoryUsers({ q: "findme" })).items.map((u) => u.id)).toEqual(["user_44"]);
    expect((await listDirectoryUsers({ q: "PERSON07@" })).total).toBe(1);
    expect((await listDirectoryUsers({ q: "user_12" })).total).toBe(1);
  });

  it("filters platform admins (case-insensitive), standard, verified, unverified", async () => {
    const admins = await listDirectoryUsers({ filter: "admins" });
    expect(admins.items.map((u) => u.id)).toEqual(["user_00"]);
    expect(admins.items[0]?.isPlatformAdmin).toBe(true);
    expect((await listDirectoryUsers({ filter: "standard" })).total).toBe(44);
    expect((await listDirectoryUsers({ filter: "unverified" })).total).toBe(9);
    expect((await listDirectoryUsers({ filter: "verified" })).total).toBe(36);
  });

  it("treats LIKE wildcards in search as literal characters", async () => {
    expect((await listDirectoryUsers({ q: "%" })).total).toBe(0);
  });
});

describe("directory workspaces pagination + filtering", () => {
  it("pages 20 at a time and clamps", async () => {
    const p1 = await listDirectoryWorkspaces({ page: 1 });
    expect(p1.items).toHaveLength(20);
    expect(p1).toMatchObject({ total: 25, grandTotal: 25, totalPages: 2 });
    const p9 = await listDirectoryWorkspaces({ page: 9 });
    expect(p9.page).toBe(2);
    expect(p9.items).toHaveLength(5);
  });

  it("searches name, slug and id", async () => {
    expect((await listDirectoryWorkspaces({ q: "workspace-07" })).total).toBe(1);
    expect((await listDirectoryWorkspaces({ q: "Workspace 1" })).total).toBe(10); // 10..19
    expect((await listDirectoryWorkspaces({ q: "org_showcase" })).total).toBe(1);
  });

  it("filters protected, standard, with members, empty", async () => {
    const prot = await listDirectoryWorkspaces({ filter: "protected" });
    expect(prot.items.map((o) => o.id)).toEqual(["org_showcase"]);
    expect(prot.items[0]?.isProtected).toBe(true);
    expect((await listDirectoryWorkspaces({ filter: "standard" })).total).toBe(24);
    expect((await listDirectoryWorkspaces({ filter: "empty" })).total).toBe(7); // 0,4,..24
    expect((await listDirectoryWorkspaces({ filter: "members" })).total).toBe(18);
  });

  it("combines search and filter, and reports filtered totals", async () => {
    const r = await listDirectoryWorkspaces({ q: "workspace-0", filter: "empty" });
    // workspace-00, 04, 08 match "workspace-0" and are empty
    expect(r.total).toBe(3);
    expect(r.grandTotal).toBe(25);
  });

  it("reflects deletions by clamping back to the previous page", async () => {
    // Delete the 5 workspaces on page 2 → page 2 no longer exists.
    for (const n of ["00", "01", "02", "03", "04"]) {
      const id = n === "00" ? "org_showcase_never" : `org_${n}`;
      await testDb.delete(schema.member).where(eq(schema.member.organizationId, id));
      await testDb.delete(schema.organization).where(eq(schema.organization.id, id));
    }
    const r = await listDirectoryWorkspaces({ page: 2 });
    expect(r.total).toBe(21);
    expect(r.page).toBe(2);
    await testDb.delete(schema.member).where(eq(schema.member.organizationId, "org_05"));
    await testDb.delete(schema.organization).where(eq(schema.organization.id, "org_05"));
    const r2 = await listDirectoryWorkspaces({ page: 2 });
    expect(r2.total).toBe(20);
    expect(r2.page).toBe(1);
    expect(r2.items).toHaveLength(20);
  });
});
