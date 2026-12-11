import { and, asc, eq, getTableColumns, inArray, sql } from "drizzle-orm";
import { strToU8, zipSync } from "fflate";
import { toCsv, withBom } from "@/lib/csv";
import { defaults } from "@/lib/config/defaults";
import { type Db, db as defaultDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { sendTemplateEmail } from "@/lib/email/send";
import { registerJobHandler } from "@/lib/jobs/handlers";
import { enqueue } from "@/lib/jobs/queue";
import type { JobHandler } from "@/lib/jobs/types";
import { presignOrgDownload, putObject } from "@/lib/storage/r2";
import type { AppContext } from "@/lib/tenancy/context";
import { orgScopedTables } from "@/lib/tenancy/org-tables";
import { recordAudit } from "./audit";

/**
 * Org data export (blueprint Phase 9b, GDPR portability): gathers EVERY
 * org-scoped row — tables are enumerated from the schema barrel, so a future
 * table joins the export automatically — into one JSON bundle plus per-table
 * CSVs, zipped in memory (fflate).
 *
 * DELIVERY PATHS:
 *  - PRIMARY: the synchronous download route
 *    /api/orgs/[orgSlug]/export/archive streams buildExportZip() directly —
 *    no storage, no email, works without R2.
 *  - DORMANT: the job path below (R2 upload + emailed signed link) is kept as
 *    the post-beta escape hatch for when bundles outgrow a sync response;
 *    nothing in the UI calls it while R2 is unconfigured.
 */

declare module "@/lib/jobs/types" {
  interface JobPayloads {
    /** Org id comes from the job ROW (rule 7) — the payload stays empty. */
    "org.export": Record<string, never>;
  }
}

const EXPORT_LINK_SECONDS = defaults.lifecycle.exportLinkDays * 24 * 60 * 60;

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** One export per org per UTC day — re-clicks dedupe on the unique key. */
export function exportIdempotencyKey(orgId: string, now: Date = new Date()): string {
  return `org:export:${orgId}:${isoDate(now)}`;
}

export function exportObjectKey(orgId: string, now: Date = new Date()): string {
  return `org/${orgId}/exports/${isoDate(now)}.zip`;
}

/**
 * Settings-action entry point (callers gate via orgAction "org:update").
 * Audits export.requested only when a job was actually enqueued, so a
 * same-day double click leaves one job and one audit row.
 */
export async function requestOrgExport(
  ctx: AppContext,
  database: Db = defaultDb,
  now: Date = new Date(),
): Promise<{ deduped: boolean }> {
  const result = await enqueue(
    {
      orgId: ctx.org.id,
      type: "org.export",
      payload: {},
      idempotencyKey: exportIdempotencyKey(ctx.org.id, now),
    },
    database,
  );
  if (!result.deduped) {
    await recordAudit(
      {
        orgId: ctx.org.id,
        actorMemberId: ctx.member.id,
        action: "export.requested",
        target: ctx.org.id,
      },
      database,
    );
  }
  return { deduped: result.deduped };
}

export interface OrgExportBundle {
  /** Bump when the bundle shape changes — a future importer keys off this. */
  schemaVersion: 1;
  orgId: string;
  exportedAt: string;
  /** What this bundle contains: the whole workspace, or one topic's slice. */
  scope: "full" | { topic: string };
  /** table name → row count (shared by both delivery paths + audit meta). */
  rowCounts: Record<string, number>;
  /** table name → column names, so empty tables still emit CSV headers. */
  columns: Record<string, string[]>;
  /** table name → rows, sorted by table name for determinism. */
  tables: Record<string, Array<Record<string, unknown>>>;
}

/**
 * Columns whose VALUES never belong in a download, even encrypted: the
 * ciphertext of BYOK provider keys has zero export value and nonzero risk.
 * Redacted to a presence marker so the bundle still shows a key was set.
 */
const REDACTED_COLUMNS: Record<string, string[]> = {
  aeo_ai_configs: [
    "openrouterKey",
    "openaiKey",
    "anthropicKey",
    "geminiKey",
    "perplexityKey",
    "xaiKey",
  ],
};

function redactRows(
  tableName: string,
  rows: Array<Record<string, unknown>>,
): Array<Record<string, unknown>> {
  const cols = REDACTED_COLUMNS[tableName];
  if (!cols) return rows;
  return rows.map((row) => {
    const out = { ...row };
    for (const c of cols) {
      if (c in out) out[c] = out[c] ? "[set — redacted]" : null;
    }
    return out;
  });
}

function finalizeBundle(
  orgId: string,
  now: Date,
  scope: OrgExportBundle["scope"],
  tables: Record<string, Array<Record<string, unknown>>>,
  columns: Record<string, string[]>,
): OrgExportBundle {
  const sortedTables = Object.fromEntries(
    Object.entries(tables)
      .map(([name, rows]) => [name, redactRows(name, rows)] as const)
      .sort(([a], [b]) => a.localeCompare(b)),
  );
  return {
    schemaVersion: 1,
    orgId,
    exportedAt: now.toISOString(),
    scope,
    rowCounts: Object.fromEntries(
      Object.entries(sortedTables).map(([name, rows]) => [name, rows.length]),
    ),
    columns: Object.fromEntries(Object.entries(columns).sort(([a], [b]) => a.localeCompare(b))),
    tables: sortedTables,
  };
}

/**
 * Every org-scoped table FROM THE SCHEMA BARREL (any sqlite table with an
 * org_id/organization_id column) plus the organization row itself — the same
 * enumeration the deletion-cascade test uses, so export and erasure can never
 * silently disagree about what "all org data" means.
 */
export async function gatherOrgExport(
  database: Db,
  orgId: string,
  now: Date = new Date(),
): Promise<OrgExportBundle> {
  const tables: Record<string, Array<Record<string, unknown>>> = {};
  const columns: Record<string, string[]> = {};
  // Same enumeration the deletion cascade is guarded against (orgScopedTables)
  // so export and erasure can never silently disagree about "all org data".
  // Parallel: ~18 sequential remote-Turso round trips become ~1 RTT wall time.
  await Promise.all(
    orgScopedTables().map(async ({ name, table, orgColumn }) => {
      columns[name] = Object.keys(getTableColumns(table));
      const rows = await database.select().from(table).where(eq(orgColumn, orgId));
      tables[name] = rows as Array<Record<string, unknown>>;
    }),
  );
  columns.organization = Object.keys(getTableColumns(schema.organization));
  const orgRows = await database
    .select()
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId));
  tables.organization = orgRows as Array<Record<string, unknown>>;

  return finalizeBundle(orgId, now, "full", tables, columns);
}

/**
 * Per-topic analytics slice: the query→runs→responses/citations walk for one
 * topic (the reserved value "(untagged)" selects topic IS NULL), plus the FULL
 * competitors table — without it, entityId/isOwned in citations is unreadable.
 * Deliberately EXCLUDES notes, chat, usage, members, invitations, AI config:
 * a topic export is an analytics artifact, not a data-portability bundle.
 * Returns null when the topic matches no queries (route turns that into 404).
 */
export const UNTAGGED_TOPIC = "(untagged)";

export async function gatherTopicExport(
  database: Db,
  orgId: string,
  topic: string,
  now: Date = new Date(),
): Promise<OrgExportBundle | null> {
  // Match the topic the way the breakdown DISPLAYS it: trimmed, with NULL,
  // empty, and whitespace-only all collapsing into "(untagged)". A stored
  // topic of "Pricing " must be reachable from its rendered "Pricing" link.
  const trimmedTopic = sql<string>`trim(coalesce(${schema.aeoQueries.topic}, ''))`;
  const topicFilter =
    topic === UNTAGGED_TOPIC
      ? and(eq(schema.aeoQueries.orgId, orgId), eq(trimmedTopic, ""))
      : and(eq(schema.aeoQueries.orgId, orgId), eq(trimmedTopic, topic.trim()));

  const queries = (await database.select().from(schema.aeoQueries).where(topicFilter)) as Array<
    Record<string, unknown>
  >;
  if (queries.length === 0) return null;
  const queryIds = queries.map((q) => String(q.id));

  const runs = (await database
    .select()
    .from(schema.aeoVisibilityRuns)
    .where(
      and(
        eq(schema.aeoVisibilityRuns.orgId, orgId),
        inArray(schema.aeoVisibilityRuns.queryId, queryIds),
      ),
    )) as Array<Record<string, unknown>>;
  const runIds = runs.map((r) => String(r.id));

  // Join responses/citations on runId — citations.queryId is nullable and
  // unreliable; the run is the authoritative link.
  const empty: Array<Record<string, unknown>> = [];
  const [responses, citations, competitors] = await Promise.all([
    runIds.length === 0
      ? Promise.resolve(empty)
      : (database
          .select()
          .from(schema.aeoLlmResponses)
          .where(
            and(
              eq(schema.aeoLlmResponses.orgId, orgId),
              inArray(schema.aeoLlmResponses.runId, runIds),
            ),
          ) as Promise<Array<Record<string, unknown>>>),
    runIds.length === 0
      ? Promise.resolve(empty)
      : (database
          .select()
          .from(schema.aeoCitations)
          .where(
            and(eq(schema.aeoCitations.orgId, orgId), inArray(schema.aeoCitations.runId, runIds)),
          ) as Promise<Array<Record<string, unknown>>>),
    database
      .select()
      .from(schema.aeoCompetitors)
      .where(eq(schema.aeoCompetitors.orgId, orgId)) as Promise<Array<Record<string, unknown>>>,
  ]);

  const tables = {
    aeo_queries: queries,
    aeo_visibility_runs: runs,
    aeo_llm_responses: responses,
    aeo_citations: citations,
    aeo_competitors: competitors,
  };
  const columns = {
    aeo_queries: Object.keys(getTableColumns(schema.aeoQueries)),
    aeo_visibility_runs: Object.keys(getTableColumns(schema.aeoVisibilityRuns)),
    aeo_llm_responses: Object.keys(getTableColumns(schema.aeoLlmResponses)),
    aeo_citations: Object.keys(getTableColumns(schema.aeoCitations)),
    aeo_competitors: Object.keys(getTableColumns(schema.aeoCompetitors)),
  };
  return finalizeBundle(orgId, now, { topic }, tables, columns);
}

/** Pure: bundle → zip bytes (export.json + csv/{table}.csv), all in memory.
 * CSVs use the shared serialiser (formula-injection guard for model text,
 * RFC 4180 quoting, CRLF) plus a UTF-8 BOM so Excel opens them cleanly; empty
 * tables still emit a header row via bundle.columns. */
export function buildExportZip(bundle: OrgExportBundle): Uint8Array {
  const files: Record<string, Uint8Array> = {
    "export.json": strToU8(JSON.stringify(bundle, null, 2)),
  };
  for (const [name, rows] of Object.entries(bundle.tables)) {
    files[`csv/${name}.csv`] = strToU8(withBom(toCsv(rows, bundle.columns[name])));
  }
  return zipSync(files);
}

/** Injectable seams — tests record calls instead of touching R2/Resend. */
export interface ExportStorage {
  putObject(key: string, body: Uint8Array, contentType: string): Promise<void>;
  presignDownload(orgId: string, key: string, expiresInSeconds: number): Promise<string>;
}

export interface ExportDeps {
  storage: ExportStorage;
  sendTemplateEmail: typeof sendTemplateEmail;
}

const realDeps: ExportDeps = {
  storage: { putObject, presignDownload: presignOrgDownload },
  sendTemplateEmail,
};

export type ExportOutcome =
  | { outcome: "skipped"; reason: "org-missing" }
  | {
      outcome: "completed";
      key: string;
      bytes: number;
      rowCounts: Record<string, number>;
      emailedTo: string | null;
    };

/**
 * The job core (split out so tests inject storage + mailer). Idempotent:
 * a retry re-gathers and overwrites the same `org/{orgId}/exports/{date}.zip`
 * key — the org sees one file per day, never partial state.
 */
export async function exportOrgCore(
  database: Db,
  orgId: string,
  deps: ExportDeps = realDeps,
  now: Date = new Date(),
): Promise<ExportOutcome> {
  const [org] = await database
    .select()
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId));
  if (!org) return { outcome: "skipped", reason: "org-missing" };

  const bundle = await gatherOrgExport(database, orgId, now);
  const zip = buildExportZip(bundle);
  const key = exportObjectKey(orgId, now);
  await deps.storage.putObject(key, zip, "application/zip");
  const downloadUrl = await deps.storage.presignDownload(orgId, key, EXPORT_LINK_SECONDS);

  // Deliver to the (first) owner — owner exists by the personal-org guarantee.
  const [owner] = await database
    .select({ email: schema.user.email })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
    .where(and(eq(schema.member.organizationId, orgId), eq(schema.member.role, "owner")))
    .orderBy(asc(schema.member.createdAt))
    .limit(1);
  if (owner) {
    await deps.sendTemplateEmail(owner.email, "data-export", {
      organizationName: org.name,
      downloadUrl,
      expiresInDays: defaults.lifecycle.exportLinkDays,
    });
  }

  const rowCounts = bundle.rowCounts;
  await recordAudit(
    {
      orgId,
      actorMemberId: null,
      action: "export.completed",
      target: key,
      meta: { bytes: zip.byteLength, rowCounts, expiresInDays: defaults.lifecycle.exportLinkDays },
    },
    database,
  );
  console.info(
    `[lifecycle] org export complete org=${orgId} key=${key} bytes=${zip.byteLength} emailedTo=${owner?.email ?? "none"}`,
  );
  return {
    outcome: "completed",
    key,
    bytes: zip.byteLength,
    rowCounts,
    emailedTo: owner?.email ?? null,
  };
}

/** Handler factory — tests re-register with recording fakes. */
export function createOrgExportHandler(deps: ExportDeps = realDeps): JobHandler<"org.export"> {
  return async ({ db, job }) => {
    await exportOrgCore(db, job.orgId, deps);
    return undefined;
  };
}

registerJobHandler("org.export", createOrgExportHandler());
