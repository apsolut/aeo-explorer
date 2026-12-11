import { createId } from "@paralleldrive/cuid2";
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Platform tables (blueprint §3.2) — control plane, queried only inside lib/.
 * webhook_events + jobs land in Phase 1; external_batches arrives with the
 * continuation runner (Phase 6), usage_events with AI core (Phase 6b).
 */

export const webhookEvents = sqliteTable(
  "webhook_events",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    source: text().notNull(), // LEGACY: was 'stripe'. Table is unused now; kept for existing databases.
    externalId: text().notNull(),
    type: text().notNull(),
    payload: text({ mode: "json" }).$type<unknown>(),
    processedAt: integer({ mode: "timestamp" }),
    error: text(),
  },
  (t) => [uniqueIndex("webhook_events_external_id_idx").on(t.externalId)],
);

export const JOB_STATUSES = ["pending", "running", "done", "failed", "dead"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const jobs = sqliteTable(
  "jobs",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text().notNull(),
    // Platform-level (non-org) jobs like user.hard-delete set userId and use the
    // userId as the NOT-NULL orgId filler — user ids (`user_…`) and org ids
    // (`org_…`) never collide, so an org cascade (deletes jobs WHERE org_id=that
    // org) never sweeps a user job. The handler reads userId, never orgId.
    userId: text(),
    type: text().notNull(),
    payload: text({ mode: "json" }).$type<unknown>(),
    status: text().$type<JobStatus>().notNull().default("pending"),
    attempts: integer().notNull().default(0),
    maxAttempts: integer().notNull().default(3),
    runAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    lockedAt: integer({ mode: "timestamp" }),
    lockedBy: text(),
    lastError: text(),
    idempotencyKey: text(),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    updatedAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [
    index("jobs_status_run_at_idx").on(t.status, t.runAt),
    index("jobs_org_id_type_idx").on(t.orgId, t.type),
    index("jobs_user_id_idx").on(t.userId),
    uniqueIndex("jobs_idempotency_key_idx").on(t.idempotencyKey),
    // PERF index for scale: common admin/status queries + reap/claim patterns may filter status+org; composite aids index-only scans at volume.
    index("jobs_status_org_idx").on(t.status, t.orgId),
  ],
);

export const BATCH_PROVIDERS = ["anthropic", "openai", "gemini"] as const;
export type BatchProvider = (typeof BATCH_PROVIDERS)[number];

/** Tracks provider-side Batch API jobs (A§4); results map back via custom_id. */
export const externalBatches = sqliteTable(
  "external_batches",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text().notNull(),
    provider: text().$type<BatchProvider>().notNull(),
    providerBatchId: text().notNull(),
    purpose: text().$type<"extract" | "embed" | "analyze">().notNull(),
    status: text().notNull().default("submitted"),
    counts: text({ mode: "json" }).$type<{
      total: number;
      succeeded: number;
      errored: number;
    } | null>(),
    submittedAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    completedAt: integer({ mode: "timestamp" }),
    resultsProcessedAt: integer({ mode: "timestamp" }),
    resultsCursor: text(),
    error: text(),
  },
  (t) => [index("external_batches_org_id_idx").on(t.orgId, t.provider)],
);

/** Per-org AI metering (Phase 6b, manifest micro-fix 1; register item 7). */
export const usageEvents = sqliteTable(
  "usage_events",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text().notNull(),
    provider: text().notNull(),
    model: text().notNull(),
    kind: text().notNull(),
    tokensIn: integer().notNull().default(0),
    tokensOut: integer().notNull().default(0),
    costCents: integer().notNull().default(0),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [index("usage_events_org_created_idx").on(t.orgId, t.createdAt)],
);

export type Job = typeof jobs.$inferSelect;
export type NewJob = typeof jobs.$inferInsert;
export type WebhookEvent = typeof webhookEvents.$inferSelect;
export type NewWebhookEvent = typeof webhookEvents.$inferInsert;
export type ExternalBatch = typeof externalBatches.$inferSelect;
export type UsageEvent = typeof usageEvents.$inferSelect;
