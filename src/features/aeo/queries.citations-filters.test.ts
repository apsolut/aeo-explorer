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
import { listCitations } from "./queries";

vi.mock("@/lib/tenancy/db", () => ({
  getOrgDb: () => (globalThis as Record<string, unknown>).__citationsFilterTestDb,
}));

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-citations-filters-"));
const client = createClient({
  url: `file:${path.join(tempDir, "citations.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });
(globalThis as Record<string, unknown>).__citationsFilterTestDb = db;

function context(orgId: string, slug: string): AppContext {
  return {
    user: { id: `user-${orgId}`, email: `${slug}@example.com`, name: slug },
    org: {
      id: orgId,
      slug,
      mode: "team",
      brandVoice: "main",
      pendingDeletion: null,
    },
    member: { id: `member-${orgId}`, role: "owner" },
  };
}

const ctxA = context("org-citations-a", "citations-a");
const ctxB = context("org-citations-b", "citations-b");

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
  await db.insert(schema.organization).values([
    { id: ctxA.org.id, name: "Citations A", slug: ctxA.org.slug, createdAt: new Date() },
    { id: ctxB.org.id, name: "Citations B", slug: ctxB.org.slug, createdAt: new Date() },
  ]);

  await db.insert(schema.aeoVisibilityRuns).values([
    {
      id: "run-a-1",
      orgId: ctxA.org.id,
      queryId: "query-a-1",
      prompt: "An ordinary tools prompt",
      completedAt: 1_800_000_000,
    },
    {
      id: "run-a-2",
      orgId: ctxA.org.id,
      queryId: "query-a-2",
      prompt: "Which option fits the MixedCase Beacon prompt?",
      completedAt: 1_800_000_100,
    },
    {
      id: "run-b-1",
      orgId: ctxB.org.id,
      queryId: "query-b-1",
      prompt: "Private prompt for org B",
      completedAt: 1_800_000_200,
    },
  ]);
  await db.insert(schema.aeoLlmResponses).values([
    {
      id: "response-a-1",
      orgId: ctxA.org.id,
      runId: "run-a-1",
      model: "gpt-test",
      responseText: "The first answer has no fallback search term.",
    },
    {
      id: "response-a-2",
      orgId: ctxA.org.id,
      runId: "run-a-2",
      model: "claude-test",
      responseText: "The response fallback contains a Quasar signal.",
    },
    {
      id: "response-b-1",
      orgId: ctxB.org.id,
      runId: "run-b-1",
      model: "gpt-test",
      responseText: "Org B response",
    },
  ]);
  await db.insert(schema.aeoCitations).values([
    {
      id: "citation-a-acme",
      orgId: ctxA.org.id,
      runId: "run-a-1",
      queryId: "query-a-1",
      model: "gpt-test",
      entityId: "acme",
      citationUrl: "https://acme.com/guides/alpha",
      snippet: "A SnIpPeT Alpha token appears here.",
      createdAt: 1_800_000_600,
    },
    {
      id: "citation-a-not-acme",
      orgId: ctxA.org.id,
      runId: "run-a-1",
      queryId: "query-a-1",
      model: "gpt-test",
      entityId: "not-acme",
      citationUrl: "https://notacme.com/lookalike",
      snippet: "This host only contains the filter text.",
      createdAt: 1_800_000_500,
    },
    {
      id: "citation-a-www-acme",
      orgId: ctxA.org.id,
      runId: "run-a-2",
      queryId: "query-a-2",
      model: "claude-test",
      entityId: "acme",
      citationUrl: "https://www.acme.com/reviews/beta",
      snippet: "A second exact-host citation.",
      createdAt: 1_800_000_400,
    },
    {
      id: "citation-a-fallback",
      orgId: ctxA.org.id,
      runId: "run-a-2",
      queryId: "query-a-2",
      model: "claude-test",
      entityId: "other",
      citationUrl: "https://other.example/evidence",
      snippet: null,
      createdAt: 1_800_000_300,
    },
    {
      id: "citation-a-last",
      orgId: ctxA.org.id,
      runId: "run-a-2",
      queryId: "query-a-2",
      model: "claude-test",
      entityId: "docs",
      citationUrl: "https://docs.example.org/reference",
      snippet: "Last citation for paging.",
      createdAt: 1_800_000_200,
    },
    {
      id: "citation-b-private",
      orgId: ctxB.org.id,
      runId: "run-b-1",
      queryId: "query-b-1",
      model: "gpt-test",
      entityId: "private",
      citationUrl: "https://acme.com/private-org-b",
      snippet: "Private evidence must not cross orgs.",
      createdAt: 1_800_000_700,
    },
  ]);
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // A leftover temporary file on Windows is harmless.
  }
});

describe("listCitations filters", () => {
  it("matches an exact host (including www) without matching lookalike hosts", async () => {
    const rows = await listCitations(ctxA, 100, { domain: "acme.com" });
    expect(rows.map((row) => row.id)).toEqual(["citation-a-acme", "citation-a-www-acme"]);
  });

  it("applies domain offsets after exact-host filtering", async () => {
    const first = await listCitations(ctxA, 1, { domain: "acme.com", offset: 0 });
    const second = await listCitations(ctxA, 1, { domain: "acme.com", offset: 1 });
    const exhausted = await listCitations(ctxA, 1, { domain: "acme.com", offset: 2 });
    expect(first.map((row) => row.id)).toEqual(["citation-a-acme"]);
    expect(second.map((row) => row.id)).toEqual(["citation-a-www-acme"]);
    expect(exhausted).toHaveLength(0);
  });

  it("searches snippets and prompts case-insensitively", async () => {
    const snippetRows = await listCitations(ctxA, 100, { q: "SNIPPET ALPHA" });
    expect(snippetRows.map((row) => row.id)).toEqual(["citation-a-acme"]);

    const promptRows = await listCitations(ctxA, 100, { q: "mixedcase beacon" });
    expect(promptRows.map((row) => row.id)).toEqual([
      "citation-a-www-acme",
      "citation-a-fallback",
      "citation-a-last",
    ]);
  });

  it("searches response text when a citation has no stored snippet", async () => {
    const rows = await listCitations(ctxA, 100, { q: "QUASAR" });
    expect(rows.map((row) => row.id)).toEqual(["citation-a-fallback"]);
  });

  it("applies offset paging without overlap", async () => {
    const first = await listCitations(ctxA, 2, { offset: 0 });
    const second = await listCitations(ctxA, 2, { offset: 2 });
    expect(first.map((row) => row.id)).toEqual(["citation-a-acme", "citation-a-not-acme"]);
    expect(second.map((row) => row.id)).toEqual(["citation-a-www-acme", "citation-a-fallback"]);
    expect(first.some((row) => second.some((other) => other.id === row.id))).toBe(false);
  });

  it("keeps every result scoped to the calling organization", async () => {
    const rowsA = await listCitations(ctxA, 100);
    const rowsB = await listCitations(ctxB, 100);
    expect(rowsA.map((row) => row.id)).not.toContain("citation-b-private");
    expect(rowsB.map((row) => row.id)).toEqual(["citation-b-private"]);
  });
});
