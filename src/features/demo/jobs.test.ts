// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import * as schema from "@/lib/db/schema";

/**
 * The nightly reset deletes workspaces, so its refusal paths matter more than
 * its happy path. The property under test: a missing or wrong allowlist must
 * delete NOTHING — never "everything is disposable".
 */

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-demo-reset-"));
const client = createClient({
  url: `file:${path.join(tempDir, "reset.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

const SHOWCASE = "org-showcase";
const SANDBOX = "org-sandbox";
const OLD = new Date(Date.now() - 48 * 60 * 60 * 1000);
const RECENT = new Date();

async function loadWith(protectedIds: string | undefined) {
  vi.resetModules();
  vi.doMock("@/lib/config/env", () => ({ env: { DEMO_PROTECTED_ORG_IDS: protectedIds } }));
  return import("./jobs");
}

async function seed() {
  await db.delete(schema.member);
  await db.delete(schema.organization);
  await db.delete(schema.user);

  await db.insert(schema.organization).values([
    { id: SHOWCASE, name: "Showcase", slug: "showcase", createdAt: OLD },
    { id: SANDBOX, name: "Visitor", slug: "visitor", createdAt: OLD },
    { id: "org-fresh", name: "Fresh", slug: "fresh", createdAt: RECENT },
  ]);
  await db.insert(schema.user).values([
    { id: "u-owner", name: "Owner", email: "owner@example.com", emailVerified: true },
    { id: "u-visitor", name: "Visitor", email: "visitor@example.com", emailVerified: true },
  ]);
  await db.insert(schema.member).values([
    { id: "m1", organizationId: SHOWCASE, userId: "u-owner", role: "owner", createdAt: OLD },
    { id: "m2", organizationId: SANDBOX, userId: "u-visitor", role: "owner", createdAt: OLD },
    // The visitor also browses the showcase — deleting their sandbox must not
    // delete the account itself.
    { id: "m3", organizationId: SHOWCASE, userId: "u-visitor", role: "member", createdAt: OLD },
  ]);
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
});

afterEach(() => {
  vi.resetModules();
  vi.doUnmock("@/lib/config/env");
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // leftover temp file on Windows is harmless
  }
});

describe("planDemoReset refusals", () => {
  it("refuses when the allowlist is unset", async () => {
    await seed();
    const { planDemoReset } = await loadWith(undefined);
    const plan = await planDemoReset(db);
    expect(plan.refused).toMatch(/empty/i);
    expect(plan.orgIds).toEqual([]);
  });

  it("refuses when the allowlist names orgs that don't exist", async () => {
    await seed();
    const { planDemoReset } = await loadWith("org-typo-does-not-exist");
    const plan = await planDemoReset(db);
    expect(plan.refused).toMatch(/none exist/i);
    expect(plan.orgIds).toEqual([]);
  });
});

describe("planDemoReset selection", () => {
  it("targets sandboxes, never the protected showcase", async () => {
    await seed();
    const { planDemoReset } = await loadWith(SHOWCASE);
    const plan = await planDemoReset(db);
    expect(plan.refused).toBeUndefined();
    expect(plan.orgIds).toContain(SANDBOX);
    expect(plan.orgIds).not.toContain(SHOWCASE);
  });

  it("spares workspaces inside the grace window", async () => {
    await seed();
    const { planDemoReset } = await loadWith(SHOWCASE);
    const plan = await planDemoReset(db);
    expect(plan.orgIds).not.toContain("org-fresh");
  });

  it("spares a paying workspace even if it is not on the allowlist", async () => {
    await seed();
    await db.insert(schema.organization).values({
      id: "org-paid",
      name: "Paid",
      slug: "paid",
      plan: "pro",
      createdAt: OLD,
    });
    const { planDemoReset } = await loadWith(SHOWCASE);
    const plan = await planDemoReset(db);
    expect(plan.orgIds).not.toContain("org-paid");
    expect(plan.orgIds).toContain(SANDBOX);
  });

  it("keeps a user who also belongs to a protected workspace", async () => {
    await seed();
    const { planDemoReset } = await loadWith(SHOWCASE);
    const plan = await planDemoReset(db);
    // u-visitor owns the doomed sandbox but is also a showcase member.
    expect(plan.userIds).not.toContain("u-visitor");
    expect(plan.userIds).not.toContain("u-owner");
  });
});

describe("applyDemoReset", () => {
  it("removes the sandbox and leaves the showcase intact", async () => {
    await seed();
    const { planDemoReset, applyDemoReset } = await loadWith(SHOWCASE);
    await applyDemoReset(db, await planDemoReset(db));

    const orgs = await db.select({ id: schema.organization.id }).from(schema.organization);
    const ids = orgs.map((o) => String(o.id));
    expect(ids).toContain(SHOWCASE);
    expect(ids).toContain("org-fresh");
    expect(ids).not.toContain(SANDBOX);
  });

  it("is a no-op when the plan was refused", async () => {
    await seed();
    const { planDemoReset, applyDemoReset } = await loadWith(undefined);
    await applyDemoReset(db, await planDemoReset(db));
    const orgs = await db.select({ id: schema.organization.id }).from(schema.organization);
    expect(orgs).toHaveLength(3);
  });
});
