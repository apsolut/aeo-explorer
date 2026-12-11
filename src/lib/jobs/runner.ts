import { and, asc, count, desc, eq, inArray, lt, lte, or, sql } from "drizzle-orm";
import { defaults } from "@/lib/config/defaults";
import "server-only";

import { env } from "@/lib/config/env";
import { type Db, db as defaultDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { getHandler } from "./handlers";
import type { JobPayloads, JobType } from "./types";

/** Robust rowsAffected for conditional UPDATE/DELETE results across libsql/drizzle result shapes.
 * Used for atomic claim + reap (tx-like semantics without full .transaction to avoid SQLITE_BUSY).
 */
function getRowsAffected(result: unknown): number {
  if (!result || typeof result !== "object") return 0;
  const r = result as { rowsAffected?: number; meta?: { changes?: number } };
  return r.rowsAffected ?? r.meta?.changes ?? 0;
}

export interface RunnerOptions {
  database?: Db;
  now?: Date;
  batchSize?: number;
  timeBudgetMs?: number;
  lockedBy?: string;
  lockTimeoutMs?: number;
}

export interface RunnerStats {
  claimed: number;
  done: number;
  failed: number;
  dead: number;
  rescheduled: number;
  skippedDisabled: number;
  reaped: number;
}

/** JOBS_DISABLED kill switch (register item 3): comma list of types, or "*". */
export function disabledJobTypes(): Set<string> {
  return new Set(
    (env.JOBS_DISABLED ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

/**
 * Claim-and-execute loop (blueprint Phase 6). The claim is an optimistic
 * UPDATE ... WHERE status='pending' AND run_at <= now — with two concurrent
 * runners, rowsAffected tells exactly one of them it won that job.
 */
export async function runPendingJobs(opts: RunnerOptions = {}): Promise<RunnerStats> {
  const db = opts.database ?? defaultDb;
  const now = opts.now ?? new Date();
  const batchSize = opts.batchSize ?? defaults.jobs.workerBatchSize;
  const timeBudgetMs = opts.timeBudgetMs ?? defaults.jobs.workerTimeBudgetMs;
  const lockedBy = opts.lockedBy ?? `runner-${Math.random().toString(36).slice(2, 10)}`;
  const startedAt = Date.now();
  const stats: RunnerStats = {
    claimed: 0,
    done: 0,
    failed: 0,
    dead: 0,
    rescheduled: 0,
    skippedDisabled: 0,
    reaped: 0,
  };

  const disabled = disabledJobTypes();
  if (disabled.has("*")) return stats;

  // Reap crashed claims FIRST: a job left 'running' past the lock timeout (worker
  // OOM / serverless timeout) is requeued so it isn't stranded forever — which
  // would silently leave e.g. a hard-delete (GDPR erasure) job never completing,
  // the org soft-deleted with data intact, and no alert. Re-running is safe
  // (rule 7: handlers re-check state). attempts is NOT bumped — a crash is not a
  // handler failure.
  const lockTimeoutMs = opts.lockTimeoutMs ?? defaults.jobs.lockTimeoutMs;
  const reapBefore = new Date(now.getTime() - lockTimeoutMs);
  // Reap crashed claims FIRST (tx-like atomic via conditional UPDATE + rowsAffected, not full tx).
  // Full tx avoided to prevent SQLITE_BUSY under libsql file tests + serverless high-conc (original design).
  // Semantics are tx-like (atomic win for the reaper); reap lock timeout keeps stuck jobs moving.
  // Attempts untouched on reap (crash != failure).
  const reaped = await db
    .update(schema.jobs)
    .set({
      status: "pending",
      lockedAt: null,
      lockedBy: null,
      lastError: "reclaimed: lock expired (worker crash or timeout)",
      updatedAt: now,
    })
    .where(and(eq(schema.jobs.status, "running"), lt(schema.jobs.lockedAt, reapBefore)));
  const reapedRows = getRowsAffected(reaped);
  stats.reaped = reapedRows;
  if (reapedRows > 0) {
    console.warn(`[jobs] reaped ${reapedRows} stuck running job(s) past lock timeout`);
  }

  // JOBS PERF: occasional cleanup of completed/dead to keep table small (scans in worker stay fast at scale).
  // Best-effort, ~every 10th invocation or so. 7d retention.
  if (Math.random() < 0.1) {
    try {
      const cutoff = new Date(now.getTime() - 7 * 86400_000);
      const cleaned = await db
        .delete(schema.jobs)
        .where(and(eq(schema.jobs.status, "done"), lt(schema.jobs.updatedAt, cutoff)));
      const cleanedCount = getRowsAffected(cleaned);
      if (cleanedCount > 0) {
        console.info(`[jobs] cleaned ${cleanedCount} old done jobs`);
      }
      // also dead older
      await db
        .delete(schema.jobs)
        .where(and(eq(schema.jobs.status, "dead"), lt(schema.jobs.updatedAt, cutoff)))
        .catch(() => {});
    } catch {} // SEC-30: best-effort old job cleanup (infra, not org feature data); Turso compat.
  }

  const candidates = await db
    .select({ id: schema.jobs.id, type: schema.jobs.type })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.status, "pending"), lte(schema.jobs.runAt, now)))
    .orderBy(asc(schema.jobs.runAt))
    .limit(batchSize);

  // SCALE: process claimed jobs with limited concurrency (mapWith style).
  // Atomic claim/reap (tx semantics via conditional update) + conc + batch from defaults (06-MONITOR-JOBS).
  // For monitor swarm jobs + signals/citations. Safe parallel post-claim.
  // Within timeBudget; handlers independent once claimed.
  const JOB_CONCURRENCY = defaults.jobs.workerConcurrency;

  async function mapWithConcurrency<T, R>(
    items: T[],
    limit: number,
    fn: (item: T, index: number) => Promise<R>,
  ): Promise<R[]> {
    const results: R[] = [];
    for (let start = 0; start < items.length; start += limit) {
      if (Date.now() - startedAt > timeBudgetMs) break;
      const slice = items.slice(start, start + limit);
      const baseIdx = start;
      const batch = await Promise.all(slice.map((item, j) => fn(item, baseIdx + j)));
      results.push(...batch);
    }
    return results;
  }

  const processCandidate = async (candidate: { id: string; type: string }) => {
    if (Date.now() - startedAt > timeBudgetMs) return "skipped-time";
    if (disabled.has(candidate.type)) {
      stats.skippedDisabled++;
      return "skipped-disabled";
    }

    // Atomic claim (tx-safe semantics via single conditional UPDATE + rowsAffected win): safe for concurrent runners (06-MONITOR-JOBS + re-audit).
    // Full .transaction() avoided inside per-cand loop to prevent SQLITE_BUSY under libsql tests + high-concurrency (reap uses conditional); claim is the scale lock-free design.
    const claim = await db
      .update(schema.jobs)
      .set({ status: "running", lockedAt: now, lockedBy, updatedAt: now })
      .where(and(eq(schema.jobs.id, candidate.id), eq(schema.jobs.status, "pending")));
    if (getRowsAffected(claim) !== 1) return "lost-claim"; // another runner won
    stats.claimed++;
    const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, candidate.id));
    if (!job) return "no-job";

    // Owner decision (Phase 10, see create-auth sendOnSignUp): email verification is
    // best-effort only. No hard gate here (keeps the kit flexible for unverified free flows).
    // If desired, add: if (job.userId) { const u = await ... ; if (!u?.emailVerified) { mark dead or skip; } }

    try {
      const handler = getHandler(job.type as JobType);
      const result = await handler({
        db,
        job,
        payload: (job.payload ?? {}) as JobPayloads[JobType],
      });

      if (result && typeof result === "object" && "reschedule" in result) {
        // Continuation (A§5): back to pending at the new runAt; attempts untouched.
        await db
          .update(schema.jobs)
          .set({
            status: "pending",
            runAt: result.reschedule.runAt,
            payload: result.reschedule.payload ?? job.payload,
            lockedAt: null,
            lockedBy: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.jobs.id, job.id));
        stats.rescheduled++;
        return "rescheduled";
      } else {
        await db
          .update(schema.jobs)
          .set({ status: "done", lockedAt: null, lockedBy: null, updatedAt: new Date() })
          .where(eq(schema.jobs.id, job.id));
        stats.done++;
        return "done";
      }
    } catch (err) {
      const attempts = job.attempts + 1;
      const lastError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      // Phase 10 Sentry stub: Sentry.captureException(err, { tags: { jobType: job.type, org: job.orgId, attempts } });
      if (attempts >= job.maxAttempts) {
        await db
          .update(schema.jobs)
          .set({
            status: "dead",
            attempts,
            lastError,
            lockedAt: null,
            lockedBy: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.jobs.id, job.id));
        stats.dead++;
        return "dead";
      } else {
        const delaySec = defaults.jobs.retryBaseDelaySec * 2 ** (attempts - 1);
        await db
          .update(schema.jobs)
          .set({
            status: "pending",
            attempts,
            lastError,
            runAt: new Date(now.getTime() + delaySec * 1000),
            lockedAt: null,
            lockedBy: null,
            updatedAt: new Date(),
          })
          .where(eq(schema.jobs.id, job.id));
        stats.failed++;
        return "failed";
      }
    }
  };

  await mapWithConcurrency(candidates, JOB_CONCURRENCY, processCandidate);
  return stats;
}

/** Admin helper: requeue dead jobs (register item 6). */
export async function requeueDeadJobs(ids: string[], database: Db = defaultDb): Promise<number> {
  if (ids.length === 0) return 0;
  const result = await database
    .update(schema.jobs)
    .set({
      status: "pending",
      attempts: 0,
      lastError: null,
      runAt: new Date(),
      updatedAt: new Date(),
    })
    .where(and(inArray(schema.jobs.id, ids), eq(schema.jobs.status, "dead")));
  return getRowsAffected(result);
}

/** Status counts for the admin page. */
export async function jobStatusCounts(database: Db = defaultDb) {
  return database
    .select({ status: schema.jobs.status, count: sql<number>`count(*)` })
    .from(schema.jobs)
    .groupBy(schema.jobs.status);
}

/** Recent dead jobs (with orgId) for admin inspector. Raw only inside lib/. */
export async function listRecentDeadJobs(limit = 20, database: Db = defaultDb) {
  return database
    .select({
      id: schema.jobs.id,
      type: schema.jobs.type,
      orgId: schema.jobs.orgId,
      attempts: schema.jobs.attempts,
      lastError: schema.jobs.lastError,
      updatedAt: schema.jobs.updatedAt,
    })
    .from(schema.jobs)
    .where(eq(schema.jobs.status, "dead"))
    .orderBy(desc(schema.jobs.updatedAt))
    .limit(limit);
}

/** Job statuses the platform dashboard can filter by. */
export type JobStatusFilter = "pending" | "running" | "done" | "failed" | "dead";

/**
 * Most recently touched jobs for the platform dashboard, optionally filtered by
 * status. Payloads are deliberately NOT selected (may contain tenant data).
 */
export async function listRecentJobs(
  opts: { limit?: number; status?: JobStatusFilter } = {},
  database: Db = defaultDb,
) {
  const limit = Math.min(Math.max(opts.limit ?? 25, 1), 200);
  return database
    .select({
      id: schema.jobs.id,
      type: schema.jobs.type,
      orgId: schema.jobs.orgId,
      status: schema.jobs.status,
      attempts: schema.jobs.attempts,
      maxAttempts: schema.jobs.maxAttempts,
      runAt: schema.jobs.runAt,
      lastError: schema.jobs.lastError,
      updatedAt: schema.jobs.updatedAt,
    })
    .from(schema.jobs)
    .where(opts.status ? eq(schema.jobs.status, opts.status) : undefined)
    .orderBy(desc(schema.jobs.updatedAt))
    .limit(limit);
}

/** Escape LIKE wildcards so a user's "%" or "_" is matched literally. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => "\\" + c);
}

/** WHERE fragment: job id, type, org/user id or last error contains q (case-insensitive). */
function jobSearchCondition(q: string) {
  const pattern = "%" + escapeLike(q) + "%";
  return or(
    sql`${schema.jobs.id} LIKE ${pattern} ESCAPE '\\'`,
    sql`${schema.jobs.type} LIKE ${pattern} ESCAPE '\\'`,
    sql`${schema.jobs.orgId} LIKE ${pattern} ESCAPE '\\'`,
    sql`${schema.jobs.lastError} LIKE ${pattern} ESCAPE '\\'`,
  );
}

export interface JobsPageQuery {
  status?: JobStatusFilter;
  /** Exact job type (see listJobTypes). Empty/undefined = all types. */
  type?: string;
  /** Free text matched against job id, type, org/user id, and last error. */
  q?: string;
  /** 1-based requested page; clamped into range against the filtered total. */
  page?: number;
  pageSize?: number;
}

export interface JobsPage<T> {
  items: T[];
  /** Rows matching the filters (not just this page). */
  total: number;
  /** The page actually returned (requested page clamped to [1, totalPages]). */
  page: number;
  pageSize: number;
  totalPages: number;
}

export const JOBS_PAGE_SIZE_DEFAULT = 25;
export const JOBS_PAGE_SIZE_MAX = 100;

type JobListRow = Awaited<ReturnType<typeof listRecentJobs>>[number];

/**
 * Server-side paginated + filtered jobs for the platform dashboard.
 * Same column set as listRecentJobs — payloads are deliberately NOT selected
 * (may contain tenant data). Ordered by most recently updated, id as tiebreak.
 */
export async function listJobsPage(
  opts: JobsPageQuery = {},
  database: Db = defaultDb,
): Promise<JobsPage<JobListRow>> {
  const sizeOpt = Math.floor(opts.pageSize ?? JOBS_PAGE_SIZE_DEFAULT);
  const pageSize = Math.min(
    Math.max(Number.isFinite(sizeOpt) && sizeOpt > 0 ? sizeOpt : JOBS_PAGE_SIZE_DEFAULT, 1),
    JOBS_PAGE_SIZE_MAX,
  );

  const conditions = [];
  if (opts.status) conditions.push(eq(schema.jobs.status, opts.status));
  const type = opts.type?.trim();
  if (type) conditions.push(eq(schema.jobs.type, type));
  const q = opts.q?.trim();
  if (q) conditions.push(jobSearchCondition(q));
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [countRow] = await database.select({ n: count() }).from(schema.jobs).where(where);
  const total = Number(countRow?.n ?? 0);
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const requested = Number.isFinite(opts.page) ? Math.floor(opts.page as number) : 1;
  const page = Math.min(Math.max(requested, 1), totalPages);

  const items = await database
    .select({
      id: schema.jobs.id,
      type: schema.jobs.type,
      orgId: schema.jobs.orgId,
      status: schema.jobs.status,
      attempts: schema.jobs.attempts,
      maxAttempts: schema.jobs.maxAttempts,
      runAt: schema.jobs.runAt,
      lastError: schema.jobs.lastError,
      updatedAt: schema.jobs.updatedAt,
    })
    .from(schema.jobs)
    .where(where)
    .orderBy(desc(schema.jobs.updatedAt), desc(schema.jobs.id))
    .limit(pageSize)
    .offset((page - 1) * pageSize);

  return { items, total, page, pageSize, totalPages };
}

/** Distinct job types on record, alphabetical — options for the jobs type filter. */
export async function listJobTypes(database: Db = defaultDb): Promise<string[]> {
  const rows = await database
    .selectDistinct({ type: schema.jobs.type })
    .from(schema.jobs)
    .orderBy(asc(schema.jobs.type));
  return rows.map((r) => r.type);
}

/**
 * Status counts for the jobs status chips, scoped to the active type + text
 * filters (so chip numbers match what clicking the chip shows).
 */
export async function jobStatusCountsFiltered(
  opts: { type?: string; q?: string } = {},
  database: Db = defaultDb,
): Promise<Record<JobStatusFilter, number>> {
  const conditions = [];
  const type = opts.type?.trim();
  if (type) conditions.push(eq(schema.jobs.type, type));
  const q = opts.q?.trim();
  if (q) conditions.push(jobSearchCondition(q));
  const rows = await database
    .select({ status: schema.jobs.status, n: count() })
    .from(schema.jobs)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .groupBy(schema.jobs.status);
  const out: Record<JobStatusFilter, number> = {
    pending: 0,
    running: 0,
    done: 0,
    failed: 0,
    dead: 0,
  };
  for (const r of rows) {
    if (r.status in out) out[r.status as JobStatusFilter] = Number(r.n);
  }
  return out;
}
