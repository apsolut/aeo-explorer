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
import type { Db } from "@/lib/db/client";
import type { AppContext } from "@/lib/tenancy/context";

const { tempDir, client, testDb, ctxRef } = vi.hoisted(() => {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const fs = require("node:fs") as typeof import("node:fs");
  const os = require("node:os") as typeof import("node:os");
  const p = require("node:path") as typeof import("node:path");
  const { createClient: cc } = require("@libsql/client") as typeof import("@libsql/client");
  const { drizzle: dd } = require("drizzle-orm/libsql") as typeof import("drizzle-orm/libsql");
  const dir = fs.mkdtempSync(p.join(os.tmpdir(), "apsolut-scan-schedule-"));
  const c = cc({ url: `file:${p.join(dir, "sched.db").replaceAll("\\", "/")}` });
  return {
    tempDir: dir,
    client: c,
    testDb: dd({ client: c, casing: "snake_case" }) as unknown as Db,
    ctxRef: { current: null as AppContext | null },
  };
});

vi.mock("@/lib/db/client", () => ({ db: testDb }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/tenancy", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tenancy")>();
  return { ...actual, getAppContext: async () => ctxRef.current };
});

import "@/features/aeo/jobs";
const { addAeoQuery, updateAeoQuery } = await import("./actions");
const { updateWorkspaceScanSchedule } = await import("@/features/settings/actions");
const { readDefaultScanCadence, saveDefaultScanCadence } = await import("./scan-schedule");
const { getOrgsDueForVisibilityRun } = await import("./jobs");
const { AEO_CADENCES, CADENCE_INTERVAL_MS, CADENCE_LABELS, defaultScanCadenceFromMetadata } =
  await import("./lib/constants");

const ORG_A = "org_sched_a";
const ORG_B = "org_sched_b";

function ctxFor(orgId: string, role: "owner" | "admin" | "member"): AppContext {
  return {
    user: { id: `u_${role}`, email: `${role}@example.com`, name: role },
    org: { id: orgId, slug: orgId, mode: "team", brandVoice: "main", pendingDeletion: null },
    member: { id: `m_${role}`, role },
  };
}

async function cadences(orgId: string) {
  const rows = await testDb
    .select({ cadence: schema.aeoQueries.cadence })
    .from(schema.aeoQueries)
    .where(eq(schema.aeoQueries.orgId, orgId));
  return rows.map((r) => r.cadence).sort();
}

async function seedQuery(orgId: string, cadence: string) {
  const [row] = await testDb
    .insert(schema.aeoQueries)
    .values({ orgId, prompt: `seed ${cadence} ${Math.random()}`, cadence })
    .returning({ id: schema.aeoQueries.id });
  return row?.id as string;
}

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "src/lib/db/migrations" });
  await testDb.insert(schema.organization).values([
    { id: ORG_A, name: "A", slug: ORG_A, metadata: JSON.stringify({ keep: "me" }) },
    { id: ORG_B, name: "B", slug: ORG_B },
  ]);
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // harmless
  }
});

describe("every_3_days cadence", () => {
  it("is a selectable cadence with a 3-day interval and clear labels", () => {
    expect(AEO_CADENCES).toEqual([
      "manual",
      "hourly",
      "daily",
      "every_3_days",
      "weekly",
      "monthly",
    ]);
    expect(CADENCE_INTERVAL_MS.every_3_days).toBe(3 * 24 * 60 * 60 * 1000);
    expect(CADENCE_LABELS.every_3_days).toBe("Every 3 days");
    expect(CADENCE_LABELS.weekly).toBe("Every week (recommended)");
  });

  it("scheduler: an every_3_days org is due only after 3 days", async () => {
    const now = Date.now();
    const HOUR = 60 * 60 * 1000;
    const fresh = `org_e3_fresh_${now}`;
    const stale = `org_e3_stale_${now}`;
    await seedQuery(fresh, "every_3_days");
    await seedQuery(stale, "every_3_days");
    for (const [orgId, agoMs] of [
      [fresh, 2 * 24 * HOUR],
      [stale, 3 * 24 * HOUR + HOUR],
    ] as const) {
      await testDb.insert(schema.aeoVisibilityRuns).values({
        orgId,
        queryId: `q_${orgId}`,
        prompt: "run",
        status: "done",
        avgVisibility: 10,
        completedAt: Math.floor((now - agoMs) / 1000),
      });
    }
    const due = await getOrgsDueForVisibilityRun(testDb, now);
    expect(due.some((d) => d.orgId === fresh)).toBe(false);
    expect(due.find((d) => d.orgId === stale)?.intervalMs).toBe(3 * 24 * HOUR);
  });

  it("per-query edit accepts every_3_days", async () => {
    ctxRef.current = ctxFor(ORG_A, "owner");
    const id = await seedQuery(ORG_A, "weekly");
    const res = await updateAeoQuery(ORG_A, { id, cadence: "every_3_days" });
    expect(res.ok).toBe(true);
    const [row] = await testDb
      .select({ cadence: schema.aeoQueries.cadence })
      .from(schema.aeoQueries)
      .where(eq(schema.aeoQueries.id, id));
    expect(row?.cadence).toBe("every_3_days");
  });
});

describe("workspace default scan schedule", () => {
  it("defaults to weekly when unset, and parses metadata safely", async () => {
    expect(await readDefaultScanCadence(testDb, ORG_B)).toBe("weekly");
    expect(defaultScanCadenceFromMetadata(null)).toBe("weekly");
    expect(defaultScanCadenceFromMetadata("not json")).toBe("weekly");
    expect(defaultScanCadenceFromMetadata('{"defaultScanCadence":"bogus"}')).toBe("weekly");
    expect(defaultScanCadenceFromMetadata({ defaultScanCadence: "every_3_days" })).toBe(
      "every_3_days",
    );
  });

  it("saves the default, keeps other metadata keys, and applies to all queries of THIS org only", async () => {
    await testDb.delete(schema.aeoQueries);
    await seedQuery(ORG_A, "daily");
    await seedQuery(ORG_A, "manual");
    await seedQuery(ORG_A, "weekly");
    await seedQuery(ORG_B, "daily");
    await seedQuery(ORG_B, "hourly");

    ctxRef.current = ctxFor(ORG_A, "admin");
    const res = await updateWorkspaceScanSchedule(ORG_A, { cadence: "weekly", applyToAll: true });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.data.cadence).toBe("weekly");
      expect(res.data.updatedQueries).toBe(2); // daily + manual moved; weekly already matched
    }
    expect(await cadences(ORG_A)).toEqual(["weekly", "weekly", "weekly"]);
    expect(await cadences(ORG_B)).toEqual(["daily", "hourly"]); // tenant isolation
    expect(await readDefaultScanCadence(testDb, ORG_A)).toBe("weekly");
    const [org] = await testDb
      .select({ metadata: schema.organization.metadata })
      .from(schema.organization)
      .where(eq(schema.organization.id, ORG_A));
    expect(JSON.parse(org?.metadata ?? "{}")).toEqual({
      keep: "me",
      defaultScanCadence: "weekly",
    });
  });

  it("without applyToAll only the default changes; per-query overrides stay", async () => {
    await testDb.delete(schema.aeoQueries);
    const override = await seedQuery(ORG_A, "weekly");
    await seedQuery(ORG_A, "weekly");
    ctxRef.current = ctxFor(ORG_A, "owner");
    const res = await updateWorkspaceScanSchedule(ORG_A, {
      cadence: "every_3_days",
      applyToAll: false,
    });
    expect(res.ok && res.data.updatedQueries).toBe(0);
    expect(await readDefaultScanCadence(testDb, ORG_A)).toBe("every_3_days");
    expect(await cadences(ORG_A)).toEqual(["weekly", "weekly"]);

    // Per-query override survives a later global save without apply.
    const upd = await updateAeoQuery(ORG_A, { id: override, cadence: "monthly" });
    expect(upd.ok).toBe(true);
    await updateWorkspaceScanSchedule(ORG_A, { cadence: "weekly" });
    expect(await cadences(ORG_A)).toEqual(["monthly", "weekly"]);
    expect(await readDefaultScanCadence(testDb, ORG_A)).toBe("weekly");
  });

  it("members cannot change the workspace default", async () => {
    ctxRef.current = ctxFor(ORG_A, "member");
    const res = await updateWorkspaceScanSchedule(ORG_A, { cadence: "daily", applyToAll: true });
    expect(res.ok).toBe(false);
    expect(await readDefaultScanCadence(testDb, ORG_A)).toBe("weekly");
  });

  it("rejects unknown cadences", async () => {
    ctxRef.current = ctxFor(ORG_A, "owner");
    const res = await updateWorkspaceScanSchedule(ORG_A, { cadence: "fortnightly" });
    expect(res.ok).toBe(false);
  });
});

describe("new queries inherit the workspace default", () => {
  it("owner: omitted cadence → workspace default (weekly when unset)", async () => {
    ctxRef.current = ctxFor(ORG_B, "owner");
    const a = await addAeoQuery(ORG_B, { prompt: "new query unset default" });
    expect(a.ok && a.data?.cadence).toBe("weekly");

    await saveDefaultScanCadence(testDb, ORG_B, "every_3_days", false);
    const b = await addAeoQuery(ORG_B, { prompt: "new query custom default" });
    expect(b.ok && b.data?.cadence).toBe("every_3_days");

    const c = await addAeoQuery(ORG_B, { prompt: "new query explicit manual", cadence: "manual" });
    expect(c.ok && c.data?.cadence).toBe("manual");
  });

  it("member: cannot schedule spend via the inherited default (stays manual)", async () => {
    await saveDefaultScanCadence(testDb, ORG_B, "weekly", false);
    ctxRef.current = ctxFor(ORG_B, "member");
    const a = await addAeoQuery(ORG_B, { prompt: "member added query" });
    expect(a.ok && a.data?.cadence).toBe("manual");
  });

  it("onboarding starter prompts no longer force daily (they inherit the default)", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/features/onboarding/actions.ts", "utf8");
    expect(src).not.toMatch(/cadence:\s*"daily"/);
  });
});
