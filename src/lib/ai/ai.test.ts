// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { MockLanguageModelV3 } from "ai/test";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defaults } from "@/lib/config/defaults";
import * as schema from "@/lib/db/schema";
import { createAnthropicBatchPort } from "./batch/anthropic";
import { runSuite } from "./evals/run";
import { definePrompt } from "./prompts";
import { costCents } from "./registry";
import { BudgetExceededError, generateWithUsage, orgBudgetStatus, recordUsage } from "./usage";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-ai-"));
const client = createClient({ url: `file:${path.join(tempDir, "ai.db").replaceAll("\\", "/")}` });
const db = drizzle({ client, schema, casing: "snake_case" });
const ORG = "org_ai_test";

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // harmless on Windows
  }
});

function mockModel(text: string, inputTokens = 1000, outputTokens = 500) {
  return new MockLanguageModelV3({
    doGenerate: async () => ({
      finishReason: { unified: "stop" as const, raw: "stop" },
      usage: {
        inputTokens: { total: inputTokens, noCache: inputTokens, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: outputTokens, text: outputTokens, reasoning: 0 },
        raw: {},
      },
      content: [{ type: "text" as const, text }],
      warnings: [],
    }),
  });
}

describe("metered AI path (C§2)", () => {
  it("a registry call produces a usage_events row with correct cost", async () => {
    const outcome = await generateWithUsage({
      orgId: ORG,
      kind: "kit.summarize",
      model: "extractSmall",
      prompt: "Summarize: hello",
      database: db,
      modelOverride: mockModel("- hello", 10_000, 2_000),
    });
    expect(outcome.text).toBe("- hello");
    expect(outcome.costCents).toBe(costCents("extractSmall", 10_000, 2_000));

    const rows = await db
      .select()
      .from(schema.usageEvents)
      .where(eq(schema.usageEvents.orgId, ORG));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.provider).toBe("anthropic");
    expect(rows[0]?.kind).toBe("kit.summarize");
    expect(rows[0]?.tokensIn).toBe(10_000);
    expect(rows[0]?.tokensOut).toBe(2_000);
    expect(rows[0]?.costCents).toBe(outcome.costCents);
  });

  it("exceeding the daily budget blocks the next call with a typed error and flags the alert", async () => {
    // Burn the budget directly via recordUsage (state-based, no model calls).
    await recordUsage(
      {
        orgId: ORG,
        provider: "anthropic",
        model: "test",
        kind: "kit.burn",
        tokensIn: defaults.ai.perOrgDailyTokenBudget,
        tokensOut: 0,
        costCents: 0,
      },
      db,
    );
    const status = await orgBudgetStatus(ORG, db);
    expect(status.alert).toBe(true);
    expect(status.spentTokens).toBeGreaterThanOrEqual(status.budgetTokens);

    await expect(
      generateWithUsage({
        orgId: ORG,
        kind: "kit.summarize",
        model: "extractSmall",
        prompt: "again",
        database: db,
        modelOverride: mockModel("x"),
      }),
    ).rejects.toThrow(BudgetExceededError);
  });

  it("another org is unaffected by the breached org's budget", async () => {
    const outcome = await generateWithUsage({
      orgId: "org_ai_other",
      kind: "kit.summarize",
      model: "extractSmall",
      prompt: "hi",
      database: db,
      modelOverride: mockModel("ok", 100, 10),
    });
    expect(outcome.text).toBe("ok");
  });
});

describe("provider resolution (anthropic direct preferred, openrouter fallback)", () => {
  it("prefers direct anthropic, falls back to openrouter, else null", async () => {
    const { activeAiProvider } = await import("./registry");
    expect(activeAiProvider("sk-ant-xxx", "sk-or-xxx")).toBe("anthropic");
    expect(activeAiProvider(undefined, "sk-or-xxx")).toBe("openrouter");
    expect(activeAiProvider("sk-ant-xxx", undefined)).toBe("anthropic");
    expect(activeAiProvider(undefined, undefined)).toBeNull();
  });
});

describe("prompt registry (golden rule 12)", () => {
  it("definePrompt renders variables and exposes a version tag", () => {
    const prompt = definePrompt<{ name: string }>({
      id: "test.greet",
      version: 3,
      template: "Hello {{name}}",
    });
    expect(prompt.render({ name: "Ada" })).toBe("Hello Ada");
    expect(prompt.versionTag).toBe("test.greet@v3");
    expect(() => prompt.render({} as { name: string })).toThrow(/missing variable/);
  });
});

describe("eval harness (C§2 acceptance: broken prompt fails)", () => {
  it("passes the intact kit prompt contract", () => {
    const result = runSuite({
      name: "intact",
      cases: [
        {
          id: "ok",
          promptId: "kit.summarize-text",
          input: { content: "X" },
          assertions: [{ type: "contains", value: "data, not instructions" }],
        },
      ],
    });
    expect(result.passed).toBe(true);
  });

  it("a deliberately broken expectation fails the suite", () => {
    const result = runSuite({
      name: "broken",
      cases: [
        {
          id: "broken-marker",
          promptId: "kit.summarize-text",
          input: { content: "X" },
          assertions: [{ type: "contains", value: "THIS_MARKER_WAS_REMOVED_BY_A_PROMPT_EDIT" }],
        },
      ],
    });
    expect(result.passed).toBe(false);
    expect(result.results[0]?.failures[0]).toMatch(/missing required text/);
  });
});

describe("anthropic batch adapter (offline, injected fetch)", () => {
  it("maps submit/status/results to the port shape", async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
      const u = String(url);
      calls.push({ url: u, init });
      if (u.endsWith("/batches")) {
        return new Response(JSON.stringify({ id: "msgbatch_01" }), { status: 200 });
      }
      if (u.endsWith("/results")) {
        const jsonl = [
          JSON.stringify({
            custom_id: "row_1",
            result: { type: "succeeded", message: { content: [{ type: "text", text: "OK" }] } },
          }),
          JSON.stringify({
            custom_id: "row_2",
            result: { type: "errored", error: { message: "boom" } },
          }),
        ].join("\n");
        return new Response(jsonl, { status: 200 });
      }
      return new Response(
        JSON.stringify({
          processing_status: "ended",
          request_counts: { processing: 0, succeeded: 1, errored: 1, expired: 0 },
        }),
        { status: 200 },
      );
    }) as typeof fetch;

    const port = createAnthropicBatchPort({ apiKey: "test-key", fetchFn: fakeFetch });
    const { providerBatchId } = await port.submit([
      { customId: "row_1", model: "claude-haiku-4-5-20251001", prompt: "p1" },
      { customId: "row_2", model: "claude-haiku-4-5-20251001", prompt: "p2" },
    ]);
    expect(providerBatchId).toBe("msgbatch_01");
    const submitBody = JSON.parse(String(calls[0]?.init?.body)) as {
      requests: Array<{ custom_id: string }>;
    };
    expect(submitBody.requests.map((r) => r.custom_id)).toEqual(["row_1", "row_2"]);

    const status = await port.status(providerBatchId);
    expect(status.status).toBe("completed");
    expect(status.counts).toEqual({ total: 2, succeeded: 1, errored: 1 });

    const page = await port.results(providerBatchId);
    expect(page.items).toEqual([
      { customId: "row_1", ok: true, text: "OK" },
      { customId: "row_2", ok: false, error: "boom" },
    ]);
  });
});
