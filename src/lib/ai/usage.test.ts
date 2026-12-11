// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { defaults } from "@/lib/config/defaults";
import * as schema from "@/lib/db/schema";
import { aeoRunBlockedReason, globalBudgetStatus, orgBudgetStatus } from "./usage";

/**
 * The spend gate is the only thing standing between a public demo and an
 * unbounded AI bill, so it gets real coverage: a temp DB, real migrations, and
 * assertions on the states that actually cost money.
 */

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-usage-"));
const client = createClient({
  url: `file:${path.join(tempDir, "usage.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

const ORG_A = "org-aaa";
const ORG_B = "org-bbb";

async function spend(orgId: string, tokens: number) {
  await db.insert(schema.usageEvents).values({
    orgId,
    provider: "openrouter",
    model: "test-model",
    kind: "aeo.visibility",
    tokensIn: tokens,
    tokensOut: 0,
    costCents: 0,
  });
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
});

afterEach(async () => {
  await db.delete(schema.usageEvents);
});

afterAll(() => {
  client.close();
  // Windows keeps the sqlite handle briefly after close(); a failed temp-dir
  // unlink must not fail the suite.
  try {
    rmSync(tempDir, { recursive: true, force: true });
  } catch {
    /* OS reclaims the temp dir */
  }
});

describe("orgBudgetStatus", () => {
  it("counts only the org's own spend", async () => {
    await spend(ORG_A, 100);
    await spend(ORG_B, 5_000);
    const a = await orgBudgetStatus(ORG_A, db);
    expect(a.spentTokens).toBe(100);
    expect(a.budgetTokens).toBe(defaults.ai.perOrgDailyTokenBudget);
  });
});

describe("globalBudgetStatus", () => {
  it("sums spend across every org", async () => {
    await spend(ORG_A, 100);
    await spend(ORG_B, 250);
    const g = await globalBudgetStatus(db);
    expect(g.spentTokens).toBe(350);
    expect(g.budgetTokens).toBe(defaults.ai.globalDailyTokenBudget);
  });
});

describe("aeoRunBlockedReason", () => {
  it("allows a run when both budgets have room", async () => {
    await spend(ORG_A, 10);
    expect(await aeoRunBlockedReason(ORG_A, db)).toBeNull();
  });

  it("blocks when the org has exhausted its own budget", async () => {
    await spend(ORG_A, defaults.ai.perOrgDailyTokenBudget);
    const reason = await aeoRunBlockedReason(ORG_A, db);
    expect(reason).toMatch(/workspace/i);
  });

  it("blocks a fresh org once the platform-wide budget is gone", async () => {
    // The per-org cap alone can't stop N accounts each spending their limit —
    // this is the check that bounds the total bill.
    await spend(ORG_B, defaults.ai.globalDailyTokenBudget);
    const reason = await aeoRunBlockedReason("org-brand-new", db);
    expect(reason).toMatch(/demo's daily AI budget/i);
  });

  it("propagates a DB failure instead of reporting 'allowed'", async () => {
    // Callers wrap this in try/catch and refuse the run. What must never
    // happen is an unavailable gate resolving to null (= permission to spend).
    const brokenDb = {
      select: () => {
        throw new Error("connection reset");
      },
    } as unknown as typeof db;
    await expect(aeoRunBlockedReason(ORG_A, brokenDb)).rejects.toThrow();
  });
});
