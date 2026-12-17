// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import * as schema from "@/lib/db/schema";

const generateTextMock = vi.hoisted(() => {
  process.env.AI_KEY_ENCRYPTION_SECRET ??= Buffer.alloc(32, 7).toString("base64");
  return vi.fn();
});
vi.mock("ai", async (orig) => {
  const actual = await orig<typeof import("ai")>();
  return { ...actual, generateText: (...args: unknown[]) => generateTextMock(...args) };
});
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { encryptKey } from "@/lib/security/encrypt";
import { getAeoLlmResponse, runAeoMonitorRaw } from "./monitor-core";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-monitor-fail-"));
const client = createClient({
  url: `file:${path.join(tempDir, "monitor.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

const ORG = "org-monitor-fail";
const ENV_KEYS = [
  "OPENROUTER_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "GEMINI_API_KEY",
  "PERPLEXITY_API_KEY",
  "XAI_API_KEY",
  "AEO_SIMULATOR_ENABLED",
] as const;
const savedEnv: Record<string, string | undefined> = {};

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
  await db.insert(schema.organization).values({
    id: ORG,
    name: "Monitor",
    slug: "monitor-fail",
    createdAt: new Date(),
  });
});

beforeEach(() => {
  for (const k of ENV_KEYS) {
    savedEnv[k] = process.env[k];
    delete process.env[k];
  }
  generateTextMock.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(async () => {
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
  vi.restoreAllMocks();
  await db.delete(schema.aeoCitations);
  await db.delete(schema.aeoLlmResponses);
  await db.delete(schema.aeoVisibilityRuns);
  await db.delete(schema.aeoQueries);
  await db.delete(schema.aeoAiConfigs);
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // ignore
  }
});

const cfgWithOpenRouter = {
  orgId: ORG,
  enabledModels: ["gpt-5.5"],
  openrouterKey: "sk-or-v1-testtesttesttesttesttest",
  openaiKey: null,
  anthropicKey: null,
  geminiKey: null,
  perplexityKey: null,
  xaiKey: null,
  useOpenRouterAsPrimary: true,
  updatedAt: null,
} as unknown as Parameters<typeof getAeoLlmResponse>[3];

describe("getAeoLlmResponse never stores simulator output", () => {
  it("records the engine as skipped when no key is available", async () => {
    const r = await getAeoLlmResponse(
      "best AI coding tool?",
      "gpt-5.5",
      "Claude Code",
      null,
      [],
      ORG,
    );
    expect(r.outcome).toBe("skipped");
    expect(r.simulated).toBe(false);
    expect(r.providerRoute).toBe("skipped:no AI account key");
    expect(r.snippet).toBe("Skipped: no AI account key");
    expect(r.snippet).not.toMatch(/frequently recommended/);
  });

  it("records the engine as failed with a friendly reason when the provider rejects the key", async () => {
    const key = "sk-or-v1-leakedleakedleakedleaked";
    generateTextMock.mockRejectedValue(
      Object.assign(new Error(`No auth credentials found for ${key}`), { statusCode: 401 }),
    );
    const r = await getAeoLlmResponse(
      "best AI coding tool?",
      "gpt-5.5",
      "Claude Code",
      cfgWithOpenRouter,
      [],
      ORG,
    );
    expect(generateTextMock).toHaveBeenCalled();
    expect(r.outcome).toBe("failed");
    expect(r.simulated).toBe(false);
    expect(r.providerRoute?.startsWith("failed:API key invalid or expired")).toBe(true);
    expect(r.providerRoute).not.toContain(key);
    expect(r.snippet).not.toMatch(/frequently recommended/);
    const logged = (console.error as unknown as { mock: { calls: unknown[][] } }).mock.calls
      .map((c) => c.join(" "))
      .join("\n");
    expect(logged).toContain("[AEO] generateText failed");
    expect(logged).not.toContain(key);
  });

  it("keeps the simulator only behind the explicit local-dev opt-in", async () => {
    process.env.AEO_SIMULATOR_ENABLED = "true";
    const r = await getAeoLlmResponse(
      "best AI coding tool?",
      "gpt-5.5",
      "Claude Code",
      null,
      [],
      ORG,
    );
    if (process.env.NODE_ENV === "production") {
      expect(r.outcome).toBe("skipped");
    } else {
      expect(r.outcome).toBe("sample");
      expect(r.simulated).toBe(true);
    }
  });
});

describe("scheduled runs", () => {
  it("store skipped engines instead of templates, and persist no score", async () => {
    await db.insert(schema.aeoQueries).values({
      id: "q-sched",
      orgId: ORG,
      prompt: "Cursor vs Claude Code: which should I use?",
      isActive: true,
      cadence: "weekly",
    });
    await runAeoMonitorRaw(db as never, { id: ORG, slug: "monitor-fail" });
    const rows = await db
      .select()
      .from(schema.aeoLlmResponses)
      .where(eq(schema.aeoLlmResponses.orgId, ORG));
    expect(rows.length).toBeGreaterThan(0);
    const runs = await db.select().from(schema.aeoVisibilityRuns);
    expect(runs[0]?.avgVisibility ?? null).toBeNull();
    for (const row of rows) {
      expect(row.providerRoute?.startsWith("skipped:")).toBe(true);
      expect(row.simulated).toBe(false);
      expect(row.responseText).not.toMatch(/frequently recommended/);
    }
  });

  it("read the saved workspace default answer style", async () => {
    await db.insert(schema.aeoQueries).values({
      id: "q-style",
      orgId: ORG,
      prompt: "Cursor vs Claude Code: which should I use?",
      isActive: true,
      cadence: "weekly",
    });
    await db.insert(schema.aeoAiConfigs).values({
      orgId: ORG,
      enabledModels: ["gpt-5.5"],
      openrouterKey: encryptKey("sk-or-v1-testtesttesttesttesttest"),
      defaultAnswerStyle: "raw",
    });
    generateTextMock.mockResolvedValue({ text: "Claude Code is good.", usage: {} });
    await runAeoMonitorRaw(db as never, { id: ORG, slug: "monitor-fail" });
    expect(generateTextMock).toHaveBeenCalled();
    const arg = generateTextMock.mock.calls[0]?.[0] as { prompt: string };
    // "raw" ("Just the query") sends the tracked prompt with no framing.
    expect(arg.prompt).toBe("Cursor vs Claude Code: which should I use?");
  });
});
