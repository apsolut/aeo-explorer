// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { createId } from "@paralleldrive/cuid2";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { strFromU8, unzipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { defaults } from "@/lib/config/defaults";
import * as schema from "@/lib/db/schema";
import type { sendTemplateEmail } from "@/lib/email/send";
import { registerJobHandler } from "@/lib/jobs/handlers";
import { runPendingJobs } from "@/lib/jobs/runner";
import type { AppContext } from "@/lib/tenancy/context";
import {
  createOrgExportHandler,
  type ExportDeps,
  type ExportStorage,
  exportIdempotencyKey,
  exportOrgCore,
  requestOrgExport,
} from "./export";

/**
 * Phase 9b data export: the org.export job gathers every org-scoped table
 * (schema-barrel enumeration), zips JSON + per-table CSVs in memory, uploads
 * through the injected storage seam, presigns a 7-day link, emails the owner,
 * and audits completion. Same-day re-requests dedupe on the idempotency key.
 */

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-export-"));
const client = createClient({
  url: `file:${path.join(tempDir, "export.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

const DAY_MS = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // leftover temp file on Windows is harmless
  }
});

async function seedOrg(slug: string) {
  const userId = `user_${createId()}`;
  await db
    .insert(schema.user)
    .values({ id: userId, name: `Owner ${slug}`, email: `${slug}-owner@example.com` });
  const orgId = `org_${createId()}`;
  await db.insert(schema.organization).values({ id: orgId, name: `${slug} GmbH`, slug });
  const memberId = `member_${createId()}`;
  await db
    .insert(schema.member)
    .values({ id: memberId, organizationId: orgId, userId, role: "owner" });
  return { userId, orgId, memberId };
}

async function seedDomainData(orgId: string, memberId: string, inviterUserId: string) {
  await db.insert(schema.notes).values([
    { orgId, createdByMemberId: memberId, title: "alpha note", content: "c1" },
    { orgId, createdByMemberId: memberId, title: 'tricky, "quoted"\nnote', content: "c2" },
  ]);
  const threadId = createId();
  await db.insert(schema.chatThreads).values({ id: threadId, orgId, memberId });
  await db.insert(schema.chatMessages).values({
    orgId,
    threadId,
    role: "user",
    parts: [{ type: "text", text: "hi" }],
  });
  await db.insert(schema.invitation).values({
    id: `inv_${createId()}`,
    organizationId: orgId,
    email: "invitee@example.com",
    expiresAt: new Date(Date.now() + DAY_MS),
    inviterId: inviterUserId,
  });
  await db.insert(schema.usageEvents).values({
    orgId,
    provider: "anthropic",
    model: "test-model",
    kind: "chat",
  });

  // AEO tables for complete export coverage
  const aeoQueryId = createId();
  await db.insert(schema.aeoQueries).values({ id: aeoQueryId, orgId, prompt: "AEO test?" });
  const aeoRunId = createId();
  await db.insert(schema.aeoVisibilityRuns).values({
    id: aeoRunId,
    orgId,
    queryId: aeoQueryId,
    prompt: "AEO test?",
  });
  await db.insert(schema.aeoCitations).values({
    id: createId(),
    orgId,
    runId: aeoRunId,
    model: "test",
    entityId: "self",
    isOwned: true,
  });
  await db.insert(schema.aeoCompetitors).values({
    id: createId(),
    orgId,
    entityId: "rival",
    name: "Rival",
  });
  await db.insert(schema.aeoAiConfigs).values({ orgId, enabledModels: [] });
}

function ctxFor(orgId: string, slug: string, userId: string, memberId: string): AppContext {
  return {
    user: { id: userId, email: `${slug}-owner@example.com`, name: slug },
    org: { id: orgId, slug, mode: "team", brandVoice: "main", pendingDeletion: null },
    member: { id: memberId, role: "owner" },
  };
}

interface FakeCalls {
  puts: Array<{ key: string; body: Uint8Array; contentType: string }>;
  presigns: Array<{ orgId: string; key: string; expiresInSeconds: number }>;
  emails: Array<{ to: string; template: string; props: Record<string, unknown> }>;
}

function fakeDeps(): { deps: ExportDeps; calls: FakeCalls } {
  const calls: FakeCalls = { puts: [], presigns: [], emails: [] };
  const storage: ExportStorage = {
    putObject: async (key, body, contentType) => {
      calls.puts.push({ key, body, contentType });
    },
    presignDownload: async (orgId, key, expiresInSeconds) => {
      calls.presigns.push({ orgId, key, expiresInSeconds });
      return `https://signed.example/${key}?ttl=${expiresInSeconds}`;
    },
  };
  const send = (async (to: string, template: string, props: Record<string, unknown>) => {
    calls.emails.push({ to, template, props });
  }) as unknown as typeof sendTemplateEmail;
  return { deps: { storage, sendTemplateEmail: send }, calls };
}

describe("export request (settings action path)", () => {
  it("second same-day request dedupes: one job, one export.requested audit row", async () => {
    const { userId, orgId, memberId } = await seedOrg("export-dedupe");
    const ctx = ctxFor(orgId, "export-dedupe", userId, memberId);

    const first = await requestOrgExport(ctx, db);
    const second = await requestOrgExport(ctx, db);
    expect(first.deduped).toBe(false);
    expect(second.deduped).toBe(true);

    const jobs = await db
      .select()
      .from(schema.jobs)
      .where(and(eq(schema.jobs.orgId, orgId), eq(schema.jobs.type, "org.export")));
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.idempotencyKey).toBe(exportIdempotencyKey(orgId));

    const requested = await db
      .select()
      .from(schema.auditEvents)
      .where(
        and(eq(schema.auditEvents.orgId, orgId), eq(schema.auditEvents.action, "export.requested")),
      );
    expect(requested).toHaveLength(1);
    expect(requested[0]?.actorMemberId).toBe(memberId);

    // Retire this job so the worker-run test below claims only its own.
    await db
      .update(schema.jobs)
      .set({ status: "done" })
      .where(and(eq(schema.jobs.orgId, orgId), eq(schema.jobs.type, "org.export")));
  });

  it("keys are per-org per-UTC-day", () => {
    const day = new Date("2026-06-13T10:00:00Z");
    expect(exportIdempotencyKey("org_x", day)).toBe("org:export:org_x:2026-06-13");
    expect(exportIdempotencyKey("org_x", new Date("2026-06-14T00:00:01Z"))).toBe(
      "org:export:org_x:2026-06-14",
    );
  });
});

describe("org.export job (Phase 9b acceptance: export contains the complete dataset)", () => {
  it("runs through the worker: zip round-trips with all org tables, 7-day presign, owner email, completion audit", async () => {
    const { userId, orgId, memberId } = await seedOrg("export-run");
    await seedDomainData(orgId, memberId, userId);
    // Bystander org — its rows must never appear in the export.
    const bystander = await seedOrg("export-bystander");
    await db.insert(schema.notes).values({
      orgId: bystander.orgId,
      createdByMemberId: bystander.memberId,
      title: "other org note",
      content: "keep out",
    });

    const ctx = ctxFor(orgId, "export-run", userId, memberId);
    await requestOrgExport(ctx, db);

    const { deps, calls } = fakeDeps();
    registerJobHandler("org.export", createOrgExportHandler(deps));
    const stats = await runPendingJobs({ database: db });
    expect(stats.claimed).toBeGreaterThanOrEqual(1);
    expect(stats.done).toBeGreaterThanOrEqual(1);

    // Upload: one zip at org/{orgId}/exports/{yyyy-mm-dd}.zip.
    expect(calls.puts).toHaveLength(1);
    const put = calls.puts[0];
    if (!put) throw new Error("expected a putObject call");
    expect(put.key).toMatch(new RegExp(`^org/${orgId}/exports/\\d{4}-\\d{2}-\\d{2}\\.zip$`));
    expect(put.contentType).toBe("application/zip");

    // The zip parses back (fflate) into export.json + per-table CSVs.
    const files = unzipSync(put.body);
    const bundle = JSON.parse(strFromU8(files["export.json"] as Uint8Array)) as {
      orgId: string;
      exportedAt: string;
      tables: Record<string, Array<Record<string, unknown>>>;
    };
    expect(bundle.orgId).toBe(orgId);
    // Same enumeration as the deletion cascade: every org-scoped table + org row.
    expect(Object.keys(bundle.tables).sort()).toEqual(
      [
        "aeo_ai_configs",
        "aeo_citations",
        "aeo_competitors",
        "aeo_llm_responses",
        "aeo_queries",
        "aeo_visibility_runs",
        "audit_events",
        "chat_messages",
        "chat_threads",
        "confirmation_tokens",
        "external_batches",
        "invitation",
        "jobs",
        "member",
        "notes",
        "notifications",
        "organization",
        "usage_events",
      ].sort(),
    );
    expect(bundle.tables.notes).toHaveLength(2);
    expect(bundle.tables.notes?.map((n) => n.title)).toContain("alpha note");
    expect(bundle.tables.member).toHaveLength(1);
    expect(bundle.tables.organization?.[0]?.id).toBe(orgId);
    expect(bundle.tables.invitation).toHaveLength(1);
    expect(bundle.tables.chat_messages).toHaveLength(1);
    expect(bundle.tables.usage_events).toHaveLength(1);
    // The export.requested audit row rides along; nothing from the bystander.
    expect(bundle.tables.audit_events?.some((row) => row.action === "export.requested")).toBe(true);
    expect(JSON.stringify(bundle)).not.toContain(bystander.orgId);

    // One CSV per table; csv content round-trips incl. quoting.
    for (const name of Object.keys(bundle.tables)) {
      expect(files[`csv/${name}.csv`], `csv/${name}.csv missing`).toBeDefined();
    }
    const notesCsv = strFromU8(files["csv/notes.csv"] as Uint8Array);
    expect(notesCsv.split("\n")[0]).toContain("title");
    expect(notesCsv).toContain("alpha note");
    expect(notesCsv).toContain('"tricky, ""quoted""');

    // Presign respected the 7-day expiry param against the same key.
    expect(calls.presigns).toEqual([
      {
        orgId,
        key: put.key,
        expiresInSeconds: defaults.lifecycle.exportLinkDays * 24 * 60 * 60,
      },
    ]);

    // Owner got the typed data-export template with the signed link.
    expect(calls.emails).toHaveLength(1);
    expect(calls.emails[0]?.to).toBe("export-run-owner@example.com");
    expect(calls.emails[0]?.template).toBe("data-export");
    expect(calls.emails[0]?.props.downloadUrl).toBe(
      `https://signed.example/${put.key}?ttl=${defaults.lifecycle.exportLinkDays * 24 * 60 * 60}`,
    );
    expect(calls.emails[0]?.props.expiresInDays).toBe(defaults.lifecycle.exportLinkDays);

    // Completion audited as a system event targeting the object key.
    const completed = await db
      .select()
      .from(schema.auditEvents)
      .where(
        and(eq(schema.auditEvents.orgId, orgId), eq(schema.auditEvents.action, "export.completed")),
      );
    expect(completed).toHaveLength(1);
    expect(completed[0]?.actorMemberId).toBeNull();
    expect(completed[0]?.target).toBe(put.key);
    expect(completed[0]?.meta?.bytes).toBe(put.body.byteLength);
  });

  it("is state-based: a vanished org skips without touching storage (rule 7)", async () => {
    const { deps, calls } = fakeDeps();
    const result = await exportOrgCore(db, "org_never_existed", deps);
    expect(result).toEqual({ outcome: "skipped", reason: "org-missing" });
    expect(calls.puts).toEqual([]);
    expect(calls.emails).toEqual([]);
  });
});

describe("gatherTopicExport (per-topic archive walk)", () => {
  it("walks queries→runs→responses/citations by topic and includes full competitors", async () => {
    const { gatherTopicExport, buildExportZip } = await import("./export");
    const { orgId } = await seedOrg(`topic-${createId().slice(0, 6)}`);

    // Two topics; only "pricing" should be exported.
    const [qPricing] = await db
      .insert(schema.aeoQueries)
      .values({ orgId, prompt: "best pricing tool?", topic: "pricing" })
      .returning();
    const [qOther] = await db
      .insert(schema.aeoQueries)
      .values({ orgId, prompt: "unrelated", topic: "seo" })
      .returning();
    if (!qPricing || !qOther) throw new Error("seed failed");

    const [run] = await db
      .insert(schema.aeoVisibilityRuns)
      .values({ orgId, queryId: qPricing.id, prompt: qPricing.prompt, avgVisibility: 50 })
      .returning();
    const [otherRun] = await db
      .insert(schema.aeoVisibilityRuns)
      .values({ orgId, queryId: qOther.id, prompt: qOther.prompt, avgVisibility: 10 })
      .returning();
    if (!run || !otherRun) throw new Error("seed failed");

    await db.insert(schema.aeoLlmResponses).values([
      { orgId, runId: run.id, model: "gpt", mention: true, responseText: "=SUM(evil) — Acme" },
      { orgId, runId: otherRun.id, model: "gpt", mention: false, responseText: "other topic" },
    ]);
    // Citation linked via runId — queryId left NULL on purpose (the unreliable column).
    await db
      .insert(schema.aeoCitations)
      .values({ orgId, runId: run.id, model: "gpt", entityId: "acme", isOwned: true });
    await db
      .insert(schema.aeoCompetitors)
      .values({ orgId, entityId: "acme", name: "Acme", isOwned: true });

    const bundle = await gatherTopicExport(db, orgId, "pricing");
    expect(bundle).not.toBeNull();
    if (!bundle) return;
    expect(bundle.scope).toEqual({ topic: "pricing" });
    expect(bundle.rowCounts.aeo_queries).toBe(1);
    expect(bundle.rowCounts.aeo_visibility_runs).toBe(1);
    // Response + citation joined via runId, not the NULL queryId.
    expect(bundle.rowCounts.aeo_llm_responses).toBe(1);
    expect(bundle.rowCounts.aeo_citations).toBe(1);
    // Competitors always ship in full so entityIds stay readable.
    expect(bundle.rowCounts.aeo_competitors).toBe(1);
    // No portability tables in an analytics slice.
    expect(bundle.tables.notes).toBeUndefined();
    expect(bundle.tables.member).toBeUndefined();

    // The zip serialises with BOM + formula guard on model text. Assert the
    // BOM on the raw BYTES: TextDecoder (inside strFromU8) strips a leading
    // BOM during decode, so the string layer can't see it.
    const files = unzipSync(buildExportZip(bundle));
    const respBytes = files["csv/aeo_llm_responses.csv"] as Uint8Array;
    expect([respBytes[0], respBytes[1], respBytes[2]]).toEqual([0xef, 0xbb, 0xbf]);
    const respCsv = strFromU8(respBytes);
    expect(respCsv).toContain("'=SUM(evil)"); // leading = neutralised by the shared serialiser
  });

  it("returns null for a topic with no queries, and selects untagged via the reserved value", async () => {
    const { gatherTopicExport, UNTAGGED_TOPIC } = await import("./export");
    const { orgId } = await seedOrg(`untag-${createId().slice(0, 6)}`);
    await db.insert(schema.aeoQueries).values({ orgId, prompt: "no topic set", topic: null });

    expect(await gatherTopicExport(db, orgId, "nonexistent")).toBeNull();
    const bundle = await gatherTopicExport(db, orgId, UNTAGGED_TOPIC);
    expect(bundle?.rowCounts.aeo_queries).toBe(1);
  });

  it("redacts encrypted BYOK key columns in the full bundle", async () => {
    const { gatherOrgExport } = await import("./export");
    const { orgId } = await seedOrg(`redact-${createId().slice(0, 6)}`);
    await db
      .insert(schema.aeoAiConfigs)
      .values({ orgId, openrouterKey: "encrypted-ciphertext-blob", enabledModels: [] });

    const bundle = await gatherOrgExport(db, orgId);
    const cfg = bundle.tables.aeo_ai_configs?.[0] as Record<string, unknown>;
    expect(cfg).toBeDefined();
    expect(cfg.openrouterKey).toBe("[set — redacted]");
    expect(cfg.openaiKey).toBeNull();
    expect(JSON.stringify(bundle)).not.toContain("encrypted-ciphertext-blob");
  });
});
