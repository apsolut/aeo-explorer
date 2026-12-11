// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import type { ComponentProps } from "react";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { entityTermsOf } from "@/features/aeo/lib/mention-context";
import * as schema from "@/lib/db/schema";
import type { AppContext } from "@/lib/tenancy/context";
import { getAnswerRows, shapeAnswerRow, type AnalyticsQueryFilters } from "./report-queries";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-answers-"));
const client = createClient({
  url: `file:${path.join(tempDir, "answers.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

// getOrgDb is a no-op passthrough. Point it at this file so getAnswerRows runs
// against the temp database instead of the app client.
(globalThis as Record<string, unknown>).__answersExportTestDb = db;
vi.mock("@/lib/tenancy/db", () => ({
  getOrgDb: () => (globalThis as Record<string, unknown>).__answersExportTestDb,
}));

const ORG = "org-answers";
const ORG_B = "org-answers-b";
const QUERY_PRICING = "q-pricing";
const QUERY_GENERAL = "q-general";
const QUERY_B = "q-b";

const ctx: AppContext = {
  user: { id: "user-a", email: "a@example.com", name: "A" },
  org: {
    id: ORG,
    slug: "answers",
    mode: "team",
    brandVoice: "main",
    pendingDeletion: null,
  },
  member: { id: "member-a", role: "owner" },
};
const ctxB: AppContext = {
  user: { id: "user-b", email: "b@example.com", name: "B" },
  org: {
    id: ORG_B,
    slug: "answers-b",
    mode: "personal",
    brandVoice: "main",
    pendingDeletion: null,
  },
  member: { id: "member-b", role: "owner" },
};

function nowSec(): number {
  return Math.floor(Date.now() / 1000);
}

/** A bit older than N days, so a slow test cannot fall onto the wrong side of the window. */
function daysAgo(days: number): number {
  return nowSec() - days * 86400 - 120;
}

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
  await db.insert(schema.organization).values([
    { id: ORG, name: "Answers", slug: "answers", createdAt: new Date() },
    { id: ORG_B, name: "Other", slug: "answers-b", createdAt: new Date() },
  ]);
  await db.insert(schema.aeoCompetitors).values([
    {
      id: "comp-acme",
      orgId: ORG,
      entityId: "acme",
      name: "Acme",
      aliases: ["AcmeCo"],
      isOwned: true,
    },
    {
      id: "comp-rival",
      orgId: ORG,
      entityId: "rivalize",
      name: "Rivalize",
      aliases: [],
      isOwned: false,
    },
    {
      id: "comp-cursor",
      orgId: ORG,
      entityId: "cursor",
      name: "Cursor",
      aliases: [],
      isOwned: false,
      matchCaseSensitive: true,
    },
    {
      id: "comp-globex",
      orgId: ORG_B,
      entityId: "globex",
      name: "Globex",
      aliases: [],
      isOwned: true,
    },
  ]);
  await db.insert(schema.aeoQueries).values([
    {
      id: QUERY_PRICING,
      orgId: ORG,
      prompt: "Which pricing tool should we buy?",
      topic: "pricing",
    },
    { id: QUERY_GENERAL, orgId: ORG, prompt: "Best analytics?", topic: "general" },
    { id: QUERY_B, orgId: ORG_B, prompt: "Secret prompt", topic: "secret" },
  ]);
});

afterEach(async () => {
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

async function seedAnswer(opts: {
  responseId: string;
  runId: string;
  responseOrgId?: string;
  runOrgId?: string;
  queryId?: string;
  runPrompt?: string;
  completedAt: number;
  model?: string;
  providerModel?: string | null;
  providerRoute?: string | null;
  mention?: boolean;
  latencyMs?: number | null;
  simulated?: boolean;
  responseText: string;
}) {
  await db.insert(schema.aeoVisibilityRuns).values({
    id: opts.runId,
    orgId: opts.runOrgId ?? ORG,
    queryId: opts.queryId ?? QUERY_PRICING,
    prompt: opts.runPrompt ?? "stale run prompt",
    status: "done",
    completedAt: opts.completedAt,
  });
  await db.insert(schema.aeoLlmResponses).values({
    id: opts.responseId,
    orgId: opts.responseOrgId ?? ORG,
    runId: opts.runId,
    model: opts.model ?? "gpt-5.5",
    mention: opts.mention ?? false,
    responseText: opts.responseText,
    latencyMs: opts.latencyMs ?? null,
    simulated: opts.simulated ?? false,
    providerModel: opts.providerModel ?? null,
    providerRoute: opts.providerRoute ?? null,
  });
}

async function runIds(days: number, filters: AnalyticsQueryFilters = {}): Promise<string[]> {
  const rows = await getAnswerRows(ctx, days, filters);
  return rows.map((row) => row.runId);
}

const tracked = entityTermsOf([
  { entityId: "acme", name: "Acme", aliases: ["AcmeCo"], isOwned: true },
  { entityId: "rivalize", name: "Rivalize", isOwned: false },
  { entityId: "otherco", name: "Otherco", isOwned: false },
  { entityId: "cursor", name: "Cursor", matchCaseSensitive: true, isOwned: false },
]);
const names = new Map(
  tracked.map((entity) => [entity.entityId, entity.terms[0] ?? entity.entityId]),
);

describe("shapeAnswerRow", () => {
  const base = {
    completedAt: 1_700_000_000,
    runId: "run-1",
    queryId: "q-1",
    prompt: "Which tool?",
    topic: "pricing" as string | null,
    model: "gpt-5.5",
    providerModel: "openai/gpt-5.5" as string | null,
    providerRoute: "direct:openai" as string | null,
    mention: true,
    latencyMs: 321 as number | null,
    simulated: false,
    responseText: "",
  };

  it("lists the owned brand first and keeps appearance rank", () => {
    const row = shapeAnswerRow(
      {
        ...base,
        responseText: "Otherco opens, Rivalize follows, and Acme closes the list.",
      },
      tracked,
      names,
    );
    expect(row.brandsNamed).toBe("Acme #3 | Otherco #1 | Rivalize #2");
    expect(row.date).toBe(new Date(1_700_000_000 * 1000).toISOString());
    expect(row.engine).toBe("gpt-5.5");
    expect(row.mention).toBe(true);
  });

  it("keeps unique hosts in order of appearance, stripping www", () => {
    const row = shapeAnswerRow(
      {
        ...base,
        responseText:
          "See https://WWW.G2.com/a and [thread](https://www.reddit.com/r/x) plus https://g2.com/b and https://news.ycombinator.com/item?id=1.",
      },
      tracked,
      names,
    );
    expect(row.sourceDomains).toBe("g2.com | reddit.com | news.ycombinator.com");
  });

  it("uses the tracked name when only an alias matched, and skips case-sensitive misses", () => {
    const alias = shapeAnswerRow({ ...base, responseText: "Try AcmeCo today." }, tracked, names);
    expect(alias.brandsNamed).toBe("Acme #1");

    const commonWord = shapeAnswerRow(
      { ...base, mention: false, responseText: "Move the cursor toward Acme." },
      tracked,
      names,
    );
    expect(commonWord.mention).toBe(false);
    expect(commonWord.brandsNamed).toBe("Acme #1");
  });

  it("returns empty brand and source cells, and keeps the answer verbatim", () => {
    const text = `He said "hello"\n=1+1 ${"x".repeat(4000)}`;
    const row = shapeAnswerRow(
      {
        ...base,
        completedAt: null,
        topic: null,
        providerModel: null,
        providerRoute: null,
        mention: false,
        latencyMs: null,
        simulated: true,
        responseText: text,
      },
      [],
      new Map(),
    );
    expect(row.date).toBe("");
    expect(row.topic).toBeNull();
    expect(row.brandsNamed).toBe("");
    expect(row.sourceDomains).toBe("");
    expect(row.answerText).toBe(text);
    expect(row.latencyMs).toBeNull();
    expect(row.simulated).toBe(true);
    expect(row.providerModel).toBeNull();
  });
});

describe("getAnswerRows", () => {
  it("returns nothing when the org has no answers, even if brand filters are set", async () => {
    await expect(getAnswerRows(ctx)).resolves.toEqual([]);
    await expect(getAnswerRows(ctx, 30, { entityId: "missing", owned: "owned" })).resolves.toEqual(
      [],
    );
  });

  it("returns one row per answer, newest first, with verbatim text and shaped columns", async () => {
    const completedAt = daysAgo(1);
    const answerText = [
      "Move the cursor. Globex gets press, but Rivalize leads this roundup. Acme is the one we run.",
      "See https://www.g2.com/products/acme and [the thread](https://reddit.com/r/analytics) plus https://g2.com/dup.",
      `${"v".repeat(5000)}=1+1 END`,
    ].join("\n");
    await seedAnswer({
      responseId: "resp-rich",
      runId: "run-rich",
      completedAt,
      runPrompt: "stale run prompt",
      model: "gpt-5.5",
      providerModel: "openai/gpt-5.5",
      providerRoute: "direct:openai",
      mention: true,
      latencyMs: 321,
      simulated: false,
      responseText: answerText,
    });
    await seedAnswer({
      responseId: "resp-plain",
      runId: "run-plain",
      completedAt: completedAt - 50,
      model: "claude-sonnet-4.6",
      mention: false,
      simulated: true,
      responseText: "Nothing relevant here.",
    });

    const rows = await getAnswerRows(ctx, 30);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      date: new Date(completedAt * 1000).toISOString(),
      runId: "run-rich",
      queryId: QUERY_PRICING,
      prompt: "Which pricing tool should we buy?",
      topic: "pricing",
      engine: "gpt-5.5",
      providerModel: "openai/gpt-5.5",
      providerRoute: "direct:openai",
      mention: true,
      brandsNamed: "Acme #2 | Rivalize #1",
      latencyMs: 321,
      simulated: false,
      sourceDomains: "g2.com | reddit.com",
      answerText,
    });
    expect(rows[0]?.answerText.length).toBeGreaterThan(5000);
    expect(rows[0]?.answerText.endsWith("=1+1 END")).toBe(true);
    expect(rows[0]?.brandsNamed).not.toContain("Globex");
    expect(rows[0]?.brandsNamed).not.toContain("Cursor");
    expect(rows[1]).toMatchObject({
      runId: "run-plain",
      prompt: "Which pricing tool should we buy?",
      engine: "claude-sonnet-4.6",
      providerModel: null,
      providerRoute: null,
      mention: false,
      brandsNamed: "",
      latencyMs: null,
      simulated: true,
      sourceDomains: "",
      answerText: "Nothing relevant here.",
    });
  });

  it("names a brand from an alias and does not treat a lowercase common word as Cursor", async () => {
    await seedAnswer({
      responseId: "resp-alias",
      runId: "run-alias",
      completedAt: daysAgo(1),
      mention: true,
      responseText: "Try AcmeCo today.",
    });
    await seedAnswer({
      responseId: "resp-cursor",
      runId: "run-cursor",
      completedAt: daysAgo(1) - 5,
      mention: false,
      responseText: "Move the cursor toward Acme.",
    });

    const rows = await getAnswerRows(ctx, 30);
    expect(rows.map((row) => row.brandsNamed)).toEqual(["Acme #1", "Acme #1"]);
    expect(rows.map((row) => row.mention)).toEqual([true, false]);
  });

  it("keeps the stored mention flag separate from which brands the text names", async () => {
    await seedAnswer({
      responseId: "resp-flag",
      runId: "run-flag",
      completedAt: daysAgo(1),
      mention: true,
      responseText: "The category is crowded.",
    });
    await seedAnswer({
      responseId: "resp-unnamed",
      runId: "run-unnamed",
      completedAt: daysAgo(1) - 5,
      mention: false,
      responseText: "Acme only.",
    });

    const rows = await getAnswerRows(ctx, 30);
    expect(rows.map((row) => ({ mention: row.mention, brandsNamed: row.brandsNamed }))).toEqual([
      { mention: true, brandsNamed: "" },
      { mention: false, brandsNamed: "Acme #1" },
    ]);
  });

  it("hides other orgs and refuses a run or query that belongs to someone else", async () => {
    await seedAnswer({
      responseId: "resp-valid",
      runId: "run-valid",
      completedAt: daysAgo(1),
      responseText: "Valid Acme answer",
      mention: true,
    });
    await seedAnswer({
      responseId: "resp-b",
      runId: "run-b",
      responseOrgId: ORG_B,
      runOrgId: ORG_B,
      queryId: QUERY_B,
      completedAt: daysAgo(1),
      responseText: "Secret Globex answer",
      mention: true,
    });
    await seedAnswer({
      responseId: "resp-cross-run",
      runId: "run-cross",
      responseOrgId: ORG,
      runOrgId: ORG_B,
      queryId: QUERY_B,
      completedAt: daysAgo(1),
      responseText: "CROSS RUN",
    });
    await seedAnswer({
      responseId: "resp-cross-query",
      runId: "run-qcross",
      queryId: QUERY_B,
      completedAt: daysAgo(1),
      responseText: "CROSS QUERY",
    });

    const own = await getAnswerRows(ctx, 30);
    expect(own.map((row) => row.answerText)).toEqual(["Valid Acme answer"]);
    expect(own[0]?.brandsNamed).toBe("Acme #1");

    const other = await getAnswerRows(ctxB, 30);
    expect(other.map((row) => row.answerText)).toEqual(["Secret Globex answer"]);
    expect(other[0]?.brandsNamed).toBe("Globex #1");
    expect(other[0]?.prompt).toBe("Secret prompt");
    expect(other[0]?.topic).toBe("secret");
  });

  it("honors engine, prompt, and topic filters and ignores per-brand filters", async () => {
    await seedAnswer({
      responseId: "resp-price-gpt",
      runId: "run-price-gpt",
      queryId: QUERY_PRICING,
      completedAt: daysAgo(10),
      model: "gpt-5.5",
      responseText: "pricing gpt",
    });
    await seedAnswer({
      responseId: "resp-price-claude",
      runId: "run-price-claude",
      queryId: QUERY_PRICING,
      completedAt: daysAgo(10) - 10,
      model: "claude-sonnet-4.6",
      responseText: "pricing claude",
    });
    await seedAnswer({
      responseId: "resp-general",
      runId: "run-general",
      queryId: QUERY_GENERAL,
      completedAt: daysAgo(2),
      model: "gpt-5.5",
      responseText: "general gpt",
    });
    await seedAnswer({
      responseId: "resp-old",
      runId: "run-old",
      queryId: QUERY_PRICING,
      completedAt: daysAgo(40),
      model: "gpt-5.5",
      responseText: "old pricing",
    });

    expect(await runIds(30)).toEqual(["run-general", "run-price-gpt", "run-price-claude"]);
    expect(await runIds(30, { model: "claude-sonnet-4.6" })).toEqual(["run-price-claude"]);
    expect(await runIds(30, { queryId: QUERY_GENERAL })).toEqual(["run-general"]);
    expect(await runIds(30, { topic: "pricing" })).toEqual(["run-price-gpt", "run-price-claude"]);
    expect(await runIds(30, { queryId: QUERY_GENERAL, topic: "pricing" })).toEqual([]);
    expect(await runIds(30, { queryId: QUERY_GENERAL, topic: "general" })).toEqual(["run-general"]);
    expect(await runIds(30, { model: "gpt-5.5", topic: "pricing" })).toEqual(["run-price-gpt"]);
    expect(await runIds(30, { entityId: "does-not-exist", owned: "owned" })).toEqual([
      "run-general",
      "run-price-gpt",
      "run-price-claude",
    ]);
    expect(await runIds(30, { topic: "no-such-topic" })).toEqual([]);
    expect(await runIds(7)).toEqual(["run-general"]);
    expect(await runIds(90)).toEqual([
      "run-general",
      "run-price-gpt",
      "run-price-claude",
      "run-old",
    ]);
  });

  it("treats a window outside 7, 30, and 90 days as 30", async () => {
    await seedAnswer({
      responseId: "resp-mid",
      runId: "run-mid",
      completedAt: daysAgo(10),
      responseText: "mid",
    });
    await seedAnswer({
      responseId: "resp-stale",
      runId: "run-stale",
      completedAt: daysAgo(40),
      responseText: "stale",
    });

    expect(await runIds(14)).toEqual(["run-mid"]);
    expect(await runIds(0)).toEqual(["run-mid"]);
    expect(await runIds(30)).toEqual(["run-mid"]);
  });

  it("keeps the 2000 newest answers", async () => {
    const base = nowSec();
    const runs = Array.from({ length: 2001 }, (_, i) => ({
      id: `run-cap-${i}`,
      orgId: ORG,
      queryId: QUERY_PRICING,
      prompt: "cap",
      status: "done",
      completedAt: base - i,
    }));
    const responses = Array.from({ length: 2001 }, (_, i) => ({
      id: `resp-cap-${i}`,
      orgId: ORG,
      runId: `run-cap-${i}`,
      model: "gpt-5.5",
      mention: false,
      responseText: `cap-${i}`,
      simulated: false,
    }));
    for (let i = 0; i < runs.length; i += 200) {
      await db.insert(schema.aeoVisibilityRuns).values(runs.slice(i, i + 200));
      await db.insert(schema.aeoLlmResponses).values(responses.slice(i, i + 200));
    }

    const rows = await getAnswerRows(ctx, 30);
    expect(rows).toHaveLength(2000);
    expect(rows[0]).toMatchObject({ answerText: "cap-0", runId: "run-cap-0" });
    expect(rows[1999]).toMatchObject({ answerText: "cap-1999", runId: "run-cap-1999" });
    expect(rows.some((row) => row.answerText === "cap-2000")).toBe(false);
    for (let i = 1; i < rows.length; i += 250) {
      const prev = rows[i - 1];
      const cur = rows[i];
      expect(prev && cur && cur.date <= prev.date).toBe(true);
    }
  }, 30_000);
});

describe("answers export contract", () => {
  const routeSrc = readFileSync(
    path.join(process.cwd(), "src/app/api/orgs/[orgSlug]/export/route.ts"),
    "utf8",
  );
  const buttonSrc = readFileSync(
    path.join(process.cwd(), "src/features/aeo/components/reports/export-button.tsx"),
    "utf8",
  );

  function quotedListContaining(source: string, column: string): string[] {
    for (const match of source.matchAll(/\[([\s\S]*?)\]/g)) {
      const body = match[1];
      if (body == null) continue;
      const cols = [...body.matchAll(/"([^"]+)"/g)].flatMap((found) =>
        found[1] == null ? [] : [found[1]],
      );
      if (cols.includes(column)) return cols;
    }
    return [];
  }

  it("accepts dataset=answers and emits the answer columns in order", () => {
    expect(quotedListContaining(routeSrc, "answers")).toEqual([
      "brands",
      "sources",
      "topics",
      "mentions",
      "answers",
    ]);
    expect(routeSrc).toContain("(DATASETS as readonly string[]).includes(value)");
    expect(routeSrc).toContain("getAnswerRows(");
    expect(quotedListContaining(routeSrc, "answer_text")).toEqual([
      "date",
      "prompt",
      "topic",
      "engine",
      "provider_model",
      "provider_route",
      "mentioned",
      "brands_named",
      "latency_ms",
      "simulated",
      "source_domains",
      "answer_text",
    ]);
    expect(routeSrc).toMatch(/mentioned:\s*r\.mention\s*\?\s*"yes"\s*:\s*"no"/);
    expect(routeSrc).toMatch(/simulated:\s*r\.simulated\s*\?\s*"yes"\s*:\s*"no"/);
    expect(routeSrc).toContain("answer_text: r.answerText");
  });

  it("adds channel and provider_redirect to sources, right after sample_url", () => {
    expect(quotedListContaining(routeSrc, "sample_url")).toEqual([
      "domain",
      "sample_url",
      "channel",
      "provider_redirect",
      "citations",
      "main_brand",
      "competitors",
      "share_percent",
      "engines",
      "last_seen",
    ]);
    expect(routeSrc).toMatch(/channel:\s*classifySourceHost\(r\.domain\)/);
    expect(routeSrc).toMatch(
      /provider_redirect:\s*isProviderRedirect\(r\.sampleUrl \?\? ""\)\s*\?\s*"yes"\s*:\s*"no"/,
    );
  });

  it("lets the export button request the answers dataset", () => {
    type ExportDataset = ComponentProps<
      typeof import("@/features/aeo/components/reports/export-button").ExportButton
    >["dataset"];
    const answersDataset = "answers" satisfies ExportDataset;
    expect(answersDataset).toBe("answers");
    expect(buttonSrc).toContain('"brands" | "sources" | "topics" | "mentions" | "answers"');
  });
});
