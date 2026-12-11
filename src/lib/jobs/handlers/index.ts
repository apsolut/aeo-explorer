import type { JobHandler, JobType } from "../types";

/**
 * Handler registry (blueprint Phase 6). lib/ never imports features —
 * features register their handlers via registerJobHandler from their own
 * jobs.ts, and the worker route imports those modules for the side effect.
 * Golden rule 7: handlers are idempotent and check state before mutating.
 */
const handlers = new Map<JobType, JobHandler<JobType>>();

export function registerJobHandler<T extends JobType>(type: T, handler: JobHandler<T>): void {
  // The map erases per-type payload linkage; getHandler restores it by key.
  handlers.set(type, handler as unknown as JobHandler<JobType>);
}

export function getHandler<T extends JobType>(type: T): JobHandler<T> {
  const handler = handlers.get(type);
  if (!handler) throw new Error(`No handler registered for job type: ${type}`);
  return handler as unknown as JobHandler<T>;
}

// ── Kit handlers ─────────────────────────────────────────────────────

registerJobHandler("noop", async ({ payload }) => {
  if (payload.echo) console.info(`noop job: ${payload.echo}`);
  return undefined;
});

registerJobHandler("test.failing", async ({ job, payload }) => {
  const failTimes = payload.failTimes ?? Number.POSITIVE_INFINITY;
  if (job.attempts < failTimes) {
    throw new Error(`intentional failure (attempt ${job.attempts + 1})`);
  }
  return undefined;
});

registerJobHandler("test.continuation", async ({ payload }) => {
  // Three-phase state machine: submit → poll → collect → done (A§5 substrate).
  const hops = (payload.hops ?? 0) + 1;
  if (payload.phase === "submit") {
    return { reschedule: { runAt: new Date(0), payload: { phase: "poll" as const, hops } } };
  }
  if (payload.phase === "poll") {
    return { reschedule: { runAt: new Date(0), payload: { phase: "collect" as const, hops } } };
  }
  return undefined;
});
