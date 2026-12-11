// @vitest-environment node
// Regression: the showcase membership must NOT satisfy the personal-workspace
// guarantee. Before the fix, a user whose sandbox was deleted (nightly demo
// reset) but who kept the auto-joined showcase membership was never given a
// replacement workspace — permanently read-only "ghost" accounts (observed
// live: 5 of 6 auto-joined users). Env is set BEFORE the module under test
// loads, because lib/config/env parses process.env at import time.
process.env.DEMO_SHOWCASE_ORG_ID = "showcase-org-test";

import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { and, eq, ne } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";

const SHOWCASE = "showcase-org-test";
const USER = "ghost-user-1";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-showcase-test-"));
const client = createClient({
  url: `file:${path.join(tempDir, "auth.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
  await db.insert(schema.user).values({
    id: USER,
    name: "Ghost User",
    email: "ghost@example.com",
    emailVerified: false,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.insert(schema.organization).values({
    id: SHOWCASE,
    name: "Showcase",
    slug: "showcase",
    mode: "team",
    createdAt: new Date(),
  });
  await db.insert(schema.member).values({
    id: "m-showcase",
    organizationId: SHOWCASE,
    userId: USER,
    role: "member",
    createdAt: new Date(),
  });
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // leftover temp file on Windows is harmless
  }
});

describe("ensurePersonalOrg vs showcase membership", () => {
  it("creates a personal workspace even though a showcase membership exists", async () => {
    const { ensurePersonalOrg } = await import("./create-auth");

    const orgId = await ensurePersonalOrg(db, USER);
    expect(orgId).toBeTruthy();
    expect(orgId).not.toBe(SHOWCASE);

    const personal = await db
      .select()
      .from(schema.member)
      .where(and(eq(schema.member.userId, USER), ne(schema.member.organizationId, SHOWCASE)));
    expect(personal).toHaveLength(1);
    expect(personal[0]?.role).toBe("owner");

    // Idempotent: the second call returns the same workspace, no duplicates.
    const again = await ensurePersonalOrg(db, USER);
    expect(again).toBe(orgId);
  });
});
