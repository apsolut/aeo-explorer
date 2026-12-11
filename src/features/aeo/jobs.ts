import { eq, inArray, sql } from "drizzle-orm";
import { CADENCE_INTERVAL_MS } from "@/features/aeo/lib/constants";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { registerJobHandler } from "@/lib/jobs/handlers";
import { enqueue } from "@/lib/jobs/queue";

/**
 * AEO Monitor jobs (06-MONITOR-JOBS).
 * "aeo.visibility-run": drives production monitoring (scheduled or manual enqueue) via jobs runner.
 * Runner: tx claim/reap, batch, concurrency=4.
 * Path: real (BYOK/env) or sim + detectMention for citations + signals + reval. No session leak.
 * Decoupled from UI addQuery/runAllActive/runSingle (sync UX paths).
 *
 * Scheduling is CADENCE-AWARE: the cron worker only enqueues orgs whose queries are actually
 * due (see getOrgsDueForVisibilityRun). Before this, every org with any active query was
 * enqueued on every tick (one run per 5-minute window, 24/7) — harmless on the simulator,
 * runaway spend with a real provider key.
 */

declare module "@/lib/jobs/types" {
  interface JobPayloads {
    "aeo.visibility-run": {
      /** optional filters later */
      force?: boolean;
      /** True when enqueued by the cron scheduler — the runner then skips manual-cadence queries. */
      scheduled?: boolean;
    };
  }
}

/**
 * Core handler: invokes the monitor swarm for the job's org.
 * Uses raw db passed from runner (no getAppContext/session) for full cron/raw-DB compatibility.
 * Slug resolved from control-plane using the *same raw db*.
 * Dynamic import of actions only for the heavy handler body.
 */
registerJobHandler("aeo.visibility-run", async ({ db, job }) => {
  if (!job.orgId) return undefined;
  // Resolve slug using the raw job runner db (consistent raw DB path, no session).
  const [row] = await db
    .select({ slug: schema.organization.slug })
    .from(schema.organization)
    .where(eq(schema.organization.id, job.orgId))
    .limit(1);
  const slug = row?.slug || "unknown";
  const scheduled = !!(job.payload as { scheduled?: boolean } | null)?.scheduled;
  try {
    // Use raw (no getAppContext/session) to support job runner context. Real LLM/sim, detectMention, tx citations, reval.
    // SEC-21: import from non-"use server" module (keeps internal; never an action).
    const { runAeoMonitorRaw } = await import("./monitor-core");
    // Scheduled runs must not touch manual-cadence queries — those run only when the user clicks Run.
    await runAeoMonitorRaw(db, { id: job.orgId, slug }, { scheduledOnly: scheduled });
  } catch (e) {
    console.error("[aeo.jobs] visibility-run failed (runner reap/retry/dead will apply)", e);
    throw e;
  }
  return undefined;
});

/**
 * Which orgs are DUE for a scheduled visibility run right now?
 * - Only queries that are active AND have a schedulable cadence (hourly/daily/weekly) count;
 *   `manual` (and any unrecognized value) never schedules — fail-safe toward zero spend.
 * - An org's interval is the smallest cadence among its schedulable queries.
 * - Due when the org has never completed a run, or its newest completed run is older than
 *   that interval. (A manual run also resets the clock — deliberate: it just produced fresh
 *   data, so re-running on the next tick would be pure duplicate spend.)
 */
export async function getOrgsDueForVisibilityRun(
  database: Db,
  nowMs: number = Date.now(),
): Promise<Array<{ orgId: string; intervalMs: number }>> {
  const rows = await database
    .select({ orgId: schema.aeoQueries.orgId, cadence: schema.aeoQueries.cadence })
    .from(schema.aeoQueries)
    .where(eq(schema.aeoQueries.isActive, true));

  const minIntervalByOrg = new Map<string, number>();
  for (const r of rows as Array<{ orgId: string | null; cadence: string | null }>) {
    if (!r.orgId) continue;
    const interval = CADENCE_INTERVAL_MS[(r.cadence ?? "") as keyof typeof CADENCE_INTERVAL_MS];
    if (!interval) continue; // manual / unknown → never scheduled
    const prev = minIntervalByOrg.get(r.orgId);
    if (prev === undefined || interval < prev) minIntervalByOrg.set(r.orgId, interval);
  }
  if (minIntervalByOrg.size === 0) return [];

  const lastRuns = await database
    .select({
      orgId: schema.aeoVisibilityRuns.orgId,
      last: sql<number | null>`max(${schema.aeoVisibilityRuns.completedAt})`.as("last"),
    })
    .from(schema.aeoVisibilityRuns)
    .where(inArray(schema.aeoVisibilityRuns.orgId, [...minIntervalByOrg.keys()]))
    .groupBy(schema.aeoVisibilityRuns.orgId);
  const lastByOrg = new Map<string, number>();
  for (const r of lastRuns as Array<{ orgId: string; last: number | null }>) {
    if (r.last != null) lastByOrg.set(r.orgId, Number(r.last));
  }

  const due: Array<{ orgId: string; intervalMs: number }> = [];
  for (const [orgId, intervalMs] of minIntervalByOrg) {
    const lastSec = lastByOrg.get(orgId);
    if (lastSec === undefined || nowMs - lastSec * 1000 >= intervalMs) {
      due.push({ orgId, intervalMs });
    }
  }
  return due;
}

/**
 * Enqueue helper for visibility-run jobs (for scheduled monitoring via cron worker).
 * The idempotency window matches the org's cadence interval (min 5 minutes), so each org gets
 * at most one scheduled run per interval even while the previous run is still in the queue.
 * Called by /api/jobs/worker for each due org (see getOrgsDueForVisibilityRun).
 */
export async function enqueueAeoVisibilityRun(
  orgId: string,
  database?: Parameters<typeof enqueue>[1],
  intervalMs: number = 5 * 60 * 1000,
) {
  const windowMs = Math.max(5 * 60 * 1000, intervalMs);
  const window = Math.floor(Date.now() / windowMs);
  const idempotencyKey = `aeo.visibility-run:${orgId}:${windowMs}:${window}`;
  return enqueue(
    {
      orgId,
      type: "aeo.visibility-run",
      payload: { scheduled: true },
      idempotencyKey,
    },
    database,
  );
}
