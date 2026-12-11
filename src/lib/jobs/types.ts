import type { Db } from "@/lib/db/client";
import type { Job } from "@/lib/db/schema";

/**
 * Job type union + payload map (blueprint Phase 6). Features EXTEND this map
 * from their own jobs.ts via declaration merging — lib never imports features:
 *
 *   declare module "@/lib/jobs/types" {
 *     interface JobPayloads { "yours.do-thing": { id: string } }
 *   }
 *   registerJobHandler("yours.do-thing", handler);
 */
export interface JobPayloads {
  noop: { echo?: string };
  /** Test-only: drives the retry/dead-letter and continuation suites. */
  "test.failing": { failTimes?: number };
  "test.continuation": { phase: "submit" | "poll" | "collect"; hops?: number };
}

export type JobType = keyof JobPayloads;

/** Returning { reschedule } turns the job into a multi-phase state machine
 * (A§5): pending again at runAt with the new payload, attempts NOT counted. */
export type JobResult<T extends JobType = JobType> =
  | undefined
  | { reschedule: { runAt: Date; payload?: JobPayloads[T] } };

export interface JobContext<T extends JobType = JobType> {
  db: Db;
  job: Job;
  payload: JobPayloads[T];
}

export type JobHandler<T extends JobType = JobType> = (ctx: JobContext<T>) => Promise<JobResult<T>>;
