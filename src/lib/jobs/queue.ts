import { type Db, db as defaultDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import type { JobPayloads, JobType } from "./types";

export interface EnqueueOptions<T extends JobType> {
  orgId: string;
  /** Platform-level (non-org) jobs set this; org jobs leave it undefined. */
  userId?: string;
  type: T;
  payload: JobPayloads[T];
  /** Unique across all jobs; duplicates dedupe silently (golden rule 7). */
  idempotencyKey?: string;
  runAt?: Date;
}

export type EnqueueResult = { id: string; deduped: false } | { id: null; deduped: true };

/**
 * enqueue(...) — insert-first dedupe on the idempotency_key unique index,
 * never check-then-insert (golden rule 10's TOCTOU rule applies to jobs too).
 */
export async function enqueue<T extends JobType>(
  opts: EnqueueOptions<T>,
  database: Db = defaultDb,
): Promise<EnqueueResult> {
  try {
    const [row] = await database
      .insert(schema.jobs)
      .values({
        orgId: opts.orgId,
        userId: opts.userId,
        type: opts.type,
        payload: opts.payload,
        idempotencyKey: opts.idempotencyKey,
        runAt: opts.runAt ?? new Date(),
      })
      .returning({ id: schema.jobs.id });
    return { id: row?.id ?? "", deduped: false };
  } catch (err) {
    const chain = `${String(err)} ${String((err as Error).cause ?? "")}`;
    if (opts.idempotencyKey && /UNIQUE|SQLITE_CONSTRAINT/i.test(chain)) {
      return { id: null, deduped: true };
    }
    throw err;
  }
}
