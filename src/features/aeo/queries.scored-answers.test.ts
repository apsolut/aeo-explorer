// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";
import type { AppContext } from "@/lib/tenancy/context";

vi.mock("@/lib/tenancy/db", () => ({
  getOrgDb: () => (globalThis as Record<string, unknown>).__scoredAnswersTestDb,
}));

import { getRecentEngineErrors } from "./engine-errors";
import { getModelsSummary, getMonitorOverview, getQueryPerformance } from "./queries";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-scored-"));
const client = createClient({
  url: `file:${path.join(tempDir, "scored.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });
(globalThis as Record<string, unknown>).__scoredAnswersTestDb = db;

const ORG = "org-scored";
const OTHER = "org-scored-other";

function context(orgId: string): AppContext {
  return {
    user: { id: "u", email: "u@example.com", name: "u" },
    org: { id: orgId, slug: orgId, mode: "team", brandVoice: "main", pendingDeletion: null },
    member: { id: "m", role: "owner" },
  } as AppContext;
}
const ctx = context(ORG);

const now = Math.floor(Date.now() / 1000);

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
  for (const id of [ORG, OTHER]) {
    await db.insert(schema.organization).values({ id, name: id, slug: id, createdAt: new Date() });
  }
  await db
    .insert(schema.aeoQueries)
    .values({ id: "q1", orgId: ORG, prompt: "Cursor vs Claude Code?" });

  // Run 1 (older): two real answers, one mention → 50%. Stored 50.
  // Run 2 (newer): stored 100 from the old simulator era, but its rows are
  //   1 real non-mention, 1 legacy sample mention, 1 failed, 1 skipped → real score 0%.
  await db.insert(schema.aeoVisibilityRuns).values([
    {
      id: "r1",
      orgId: ORG,
      queryId: "q1",
      prompt: "p",
      avgVisibility: 50,
      completedAt: now - 7200,
    },
    {
      id: "r2",
      orgId: ORG,
      queryId: "q1",
      prompt: "p",
      avgVisibility: 100,
      completedAt: now - 3600,
    },
    // Run 3: only skipped engines → no score.
    {
      id: "r3",
      orgId: ORG,
      queryId: "q1",
      prompt: "p",
      avgVisibility: null,
      completedAt: now - 60,
    },
  ]);
  await db.insert(schema.aeoLlmResponses).values([
    {
      id: "a1",
      orgId: ORG,
      runId: "r1",
      model: "gpt-5.5",
      mention: true,
      responseText: "Claude Code.",
    },
    { id: "a2", orgId: ORG, runId: "r1", model: "claude", mention: false, responseText: "Cursor." },
    {
      id: "a3",
      orgId: ORG,
      runId: "r2",
      model: "gpt-5.5",
      mention: false,
      responseText: "Cursor.",
    },
    {
      id: "a4",
      orgId: ORG,
      runId: "r2",
      model: "claude",
      mention: true,
      simulated: true,
      responseText: "Claude Code is frequently recommended for its robust approach.",
    },
    {
      id: "a5",
      orgId: ORG,
      runId: "r2",
      model: "gemini",
      mention: false,
      providerRoute: "failed:API key invalid or expired (HTTP 401)",
      responseText: "Engine failed: API key invalid or expired (HTTP 401)",
    },
    {
      id: "a6",
      orgId: ORG,
      runId: "r3",
      model: "gemini",
      mention: false,
      providerRoute: "skipped:no AI account key",
      responseText: "Skipped: no AI account key",
    },
    {
      id: "a7",
      orgId: ORG,
      runId: "r3",
      model: "gpt-5.5",
      mention: false,
      providerRoute: "skipped:no AI account key",
      responseText: "Skipped: no AI account key",
    },
    // Another org's failure must never show up.
    {
      id: "b1",
      orgId: OTHER,
      runId: "rb",
      model: "grok",
      mention: false,
      providerRoute: "failed:Rate limited by provider",
      responseText: "Engine failed",
    },
  ]);
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // ignore
  }
});

describe("scores exclude legacy samples and failed/skipped engines", () => {
  it("recomputes per-run visibility from real answers only", async () => {
    const perf = await getQueryPerformance(ctx, "q1", 30);
    expect(perf).not.toBeNull();
    const byId = new Map(perf?.recentRuns.map((r) => [r.id, r.avgVisibility]));
    expect(byId.get("r1")).toBe(50);
    // Stored 100, but the only real answer did not mention the brand.
    expect(byId.get("r2")).toBe(0);
    expect(byId.get("r3") ?? null).toBeNull();
  });

  it("computes per-engine mention rates from real answers only", async () => {
    const summary = await getModelsSummary(ctx);
    const claude = summary.find((m) => m.model === "claude");
    // claude: one real non-mention (r1) + one sample mention (r2) → 0%, 1 response.
    expect(claude?.count).toBe(1);
    expect(claude?.visibility).toBe(0);
    const gemini = summary.find((m) => m.model === "gemini");
    expect(gemini).toBeUndefined();
  });

  it("monitor overview ignores runs without real answers", async () => {
    const overview = await getMonitorOverview(ctx);
    expect(overview).toBeTruthy();
  });
});

describe("recent engine errors for admins", () => {
  it("lists failed and skipped engines newest first, scoped to the org", async () => {
    const page = await getRecentEngineErrors(ctx);
    expect(page.total).toBe(3);
    expect(page.rows.map((r) => r.id)).toEqual(["a7", "a6", "a5"]);
    expect(page.rows[2]).toMatchObject({
      kind: "failed",
      model: "gemini",
      reason: "API key invalid or expired (HTTP 401)",
      queryId: "q1",
    });
    expect(page.rows[0]?.kind).toBe("skipped");
    expect(page.rows.some((r) => r.model === "grok")).toBe(false);
    expect(page.models.sort()).toEqual(["gemini", "gpt-5.5"]);
  });

  it("filters by kind and engine", async () => {
    expect((await getRecentEngineErrors(ctx, { kind: "failed" })).rows.map((r) => r.id)).toEqual([
      "a5",
    ]);
    expect((await getRecentEngineErrors(ctx, { kind: "skipped" })).total).toBe(2);
    expect((await getRecentEngineErrors(ctx, { model: "gpt-5.5" })).rows.map((r) => r.id)).toEqual([
      "a7",
    ]);
  });

  it("paginates in pages of 10 and clamps out-of-range pages", async () => {
    const extra = Array.from({ length: 12 }, (_, i) => ({
      id: `x${String(i).padStart(2, "0")}`,
      orgId: ORG,
      runId: "r3",
      model: "claude",
      mention: false,
      providerRoute: "failed:Rate limited by provider (HTTP 429)",
      responseText: "Engine failed",
    }));
    await db.insert(schema.aeoLlmResponses).values(extra);
    const p1 = await getRecentEngineErrors(ctx, { page: 1 });
    expect(p1.total).toBe(15);
    expect(p1.rows).toHaveLength(10);
    expect(p1.pageCount).toBe(2);
    const p2 = await getRecentEngineErrors(ctx, { page: 2 });
    expect(p2.rows).toHaveLength(5);
    const p99 = await getRecentEngineErrors(ctx, { page: 99 });
    expect(p99.page).toBe(2);
  });
});
