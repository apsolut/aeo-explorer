// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import * as schema from "@/lib/db/schema";
import { type ModelResult, persistVisibilityRun } from "./persist-run";

/**
 * The core write path: run + responses + citations, in one transaction.
 * This logic used to exist in three copies that had already drifted, so these
 * tests pin the behaviour all three callers now share.
 */

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-persist-"));
const client = createClient({
  url: `file:${path.join(tempDir, "persist.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

const ORG = "org-persist";
const QUERY = "q-1";

const COMPS = [
  { entityId: "claude-code", name: "Claude Code", isOwned: true },
  { entityId: "cursor", name: "Cursor", matchCaseSensitive: true },
  { entityId: "replit", name: "Replit" },
];

function response(over: Partial<ModelResult> = {}): ModelResult {
  return { model: "gpt-5.5", mention: false, snippet: "", latencyMs: 100, ...over };
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
  await db.insert(schema.organization).values({
    id: ORG,
    name: "Persist",
    slug: "persist",
    createdAt: new Date(),
  });
});

afterEach(async () => {
  await db.delete(schema.aeoCitations);
  await db.delete(schema.aeoLlmResponses);
  await db.delete(schema.aeoVisibilityRuns);
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // leftover temp file on Windows is harmless
  }
});

const base = {
  orgId: ORG,
  queryId: QUERY,
  prompt: "best AI coding tool?",
  trackedComps: COMPS,
  ownedEntityId: "claude-code",
};

describe("persistVisibilityRun", () => {
  it("writes the run, every response, and one citation per detected brand", async () => {
    const result = await persistVisibilityRun(db, {
      ...base,
      modelResults: [
        response({ snippet: "Claude Code and Replit are strong choices." }),
        response({ model: "claude-sonnet-4.6", snippet: "Replit is easiest to start with." }),
      ],
    });

    expect(result.runId).toBeTruthy();
    const responses = await db.select().from(schema.aeoLlmResponses);
    expect(responses).toHaveLength(2);

    const cites = await db.select().from(schema.aeoCitations);
    const ids = cites.map((c) => c.entityId).sort();
    // gpt: claude-code + replit; claude: replit
    expect(ids).toEqual(["claude-code", "replit", "replit"]);
  });

  it("scores visibility as the share of models that mentioned the main brand", async () => {
    const result = await persistVisibilityRun(db, {
      ...base,
      modelResults: [
        response({ snippet: "Claude Code is a good pick." }),
        response({ model: "gemini-3.5-flash", snippet: "Try Replit instead." }),
      ],
    });
    expect(result.visibility).toBe(50);
  });

  it("honours matchCaseSensitive, so 'move the cursor' is not a Cursor mention", async () => {
    await persistVisibilityRun(db, {
      ...base,
      modelResults: [response({ snippet: "Move the cursor to the end of the line." })],
    });
    const cites = await db.select().from(schema.aeoCitations);
    expect(cites.map((c) => c.entityId)).not.toContain("cursor");
  });

  it("reports no previous visibility on the first run, then the prior score", async () => {
    const first = await persistVisibilityRun(db, {
      ...base,
      modelResults: [response({ snippet: "Claude Code wins." })],
    });
    expect(first.previousVisibility).toBeNull();
    expect(first.visibility).toBe(100);

    const second = await persistVisibilityRun(db, {
      ...base,
      modelResults: [response({ snippet: "Replit wins." })],
    });
    // Baseline must be the earlier run, read before the new row landed.
    expect(second.previousVisibility).toBe(100);
    expect(second.visibility).toBe(0);
  });

  it("stores a context window around the mention as the snippet, not the whole answer", async () => {
    const padding = "There are many options to weigh for a team choosing tooling today. ".repeat(
      12,
    );
    await persistVisibilityRun(db, {
      ...base,
      modelResults: [
        response({ snippet: `${padding}Claude Code is the standout pick here. ${padding}` }),
      ],
    });
    const [cite] = await db.select().from(schema.aeoCitations);
    expect(cite?.snippet).toContain("Claude Code is the standout pick");
    // Trimmed to a window with ellipses on both cut edges, full text stays in responseText.
    expect(cite?.snippet?.startsWith("…")).toBe(true);
    expect(cite?.snippet?.endsWith("…")).toBe(true);
    expect(cite?.snippet?.length ?? 0).toBeLessThan(600);
    const [resp] = await db.select().from(schema.aeoLlmResponses);
    expect(resp?.responseText.length).toBeGreaterThan(1000);
  });

  it("records an owned citation when the cheap mention flag is set but detection misses", async () => {
    await persistVisibilityRun(db, {
      ...base,
      modelResults: [response({ mention: true, snippet: "Anthropic's agent is solid." })],
    });
    const cites = await db.select().from(schema.aeoCitations);
    expect(cites.map((c) => c.entityId)).toEqual(["claude-code"]);
  });

  it("ignores entities that are detected but not tracked", async () => {
    await persistVisibilityRun(db, {
      ...base,
      modelResults: [response({ snippet: "Some Unknown Tool is popular." })],
    });
    expect(await db.select().from(schema.aeoCitations)).toHaveLength(0);
  });

  it("scopes every written row to the org", async () => {
    const r = await persistVisibilityRun(db, {
      ...base,
      modelResults: [response({ snippet: "Claude Code." })],
    });
    const runs = await db
      .select()
      .from(schema.aeoVisibilityRuns)
      .where(eq(schema.aeoVisibilityRuns.orgId, ORG));
    expect(runs).toHaveLength(1);
    expect(runs[0]?.id).toBe(r.runId);
    for (const c of await db.select().from(schema.aeoCitations)) expect(c.orgId).toBe(ORG);
    for (const c of await db.select().from(schema.aeoLlmResponses)) expect(c.orgId).toBe(ORG);
  });
});

describe("persistVisibilityRun scoring excludes non-answers", () => {
  it("scores only real answers when some engines failed or were skipped", async () => {
    const r = await persistVisibilityRun(db, {
      ...base,
      modelResults: [
        response({ model: "gpt-5.5", mention: true, snippet: "Claude Code is great." }),
        response({
          model: "claude",
          mention: false,
          snippet: "Engine failed: API key invalid or expired",
          providerRoute: "failed:API key invalid or expired",
        }),
        response({
          model: "gemini",
          mention: false,
          snippet: "Skipped: no AI account key",
          providerRoute: "skipped:no AI account key",
        }),
        response({ model: "grok", mention: false, snippet: "Cursor is popular.", simulated: true }),
      ],
    });
    // 1 mention out of 1 real answer.
    expect(r.visibility).toBe(100);
    const [run] = await db
      .select()
      .from(schema.aeoVisibilityRuns)
      .where(eq(schema.aeoVisibilityRuns.id, r.runId as string));
    expect(Number(run?.avgVisibility)).toBe(100);
    // Failed/skipped/sample rows are still stored (so the UI can show them)…
    const rows = await db.select().from(schema.aeoLlmResponses);
    expect(rows).toHaveLength(4);
    // …and keep their outcome marker.
    expect(rows.map((x) => x.providerRoute).sort()).toEqual(
      [null, "failed:API key invalid or expired", null, "skipped:no AI account key"].sort(),
    );
  });

  it("stores no score when no engine produced a real answer", async () => {
    const r = await persistVisibilityRun(db, {
      ...base,
      modelResults: [
        response({
          model: "gpt-5.5",
          snippet: "Skipped: no AI account key",
          providerRoute: "skipped:no AI account key",
        }),
        response({ model: "claude", snippet: "sample", simulated: true }),
      ],
    });
    expect(r.visibility).toBeNull();
    const [run] = await db.select().from(schema.aeoVisibilityRuns);
    expect(run?.avgVisibility ?? null).toBeNull();
  });
});
