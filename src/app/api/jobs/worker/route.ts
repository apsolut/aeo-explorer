import "server-only";

import { timingSafeEqual } from "node:crypto";

import { env } from "@/lib/config/env";
import { db as defaultDb } from "@/lib/db/client";
import { enqueueAeoVisibilityRun, getOrgsDueForVisibilityRun } from "@/features/aeo/jobs";
import { runPendingJobs } from "@/lib/jobs/runner";
// Feature job registrations (side-effect — now via named import of aeo for enqueue+register).
import "@/features/example-notes/jobs";
// 06-MONITOR-JOBS: aeo.visibility-run for prod monitor swarm via runner (tx atomic claim/reap, batch/conc=4/timeBudget/lock/reap).
// Import also registers handler; named gives enqueueAeoVisibilityRun for scheduled drive.
import "@/lib/lifecycle/org-deletion";
import "@/lib/lifecycle/export";
import "@/lib/lifecycle/user-deletion";
// Registers the demo.reset handler (nightly sandbox wipe).
import "@/features/demo/jobs";

/** Cron worker — protected by CRON_SECRET.
 * Vercel Cron (prod) auto-injects the CRON_SECRET as Authorization header (raw value or Bearer form) when present.
 * Supports both for robustness. Also accepts x-vercel-cron headers from infra as additional signal.
 * maxDuration for Vercel serverless function timeout.
 */
export const maxDuration = 300;

export async function POST(req: Request): Promise<Response> {
  const authHeader = req.headers.get("authorization") || "";
  const ua = req.headers.get("user-agent") || "";
  const _hasVercelCronHeader =
    !!req.headers.get("x-vercel-cron-schedule") || ua.includes("vercel-cron");

  // Require CRON_SECRET unconditionally (fail closed per security audit).
  // Vercel headers are secondary signal only.
  if (!env.CRON_SECRET) {
    return new Response("Unauthorized (CRON_SECRET not configured)", { status: 401 });
  }
  const secret = env.CRON_SECRET;
  // Accept raw secret value or "Bearer <secret>" for Vercel Cron / infra compat.
  const provided = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : authHeader;
  let matches = false;
  if (provided.length === secret.length) {
    try {
      matches = timingSafeEqual(Buffer.from(provided), Buffer.from(secret));
    } catch {
      matches = false;
    }
  } // SEC-23: constant-time + length guard (no ===); GET delegates to POST (restricted)
  // hasVercelCronHeader is only diagnostic/secondary (fail-closed; no bypass on spoofed header).
  if (!matches) {
    return new Response("Unauthorized", { status: 401 });
  }

  // Enqueue for visibility-run (scheduled monitoring engine): on each cron tick, enqueue
  // "aeo.visibility-run" ONLY for orgs whose queries are actually due per their cadence
  // (hourly/daily/weekly; `manual` never auto-schedules). Idempotency window = the org's
  // cadence interval, so a slow queue can't double-book a slot. Previously this enqueued
  // every org with any active query on every tick (≈288 runs/org/day) — free on the
  // simulator, runaway spend with a real provider key.
  const db = defaultDb;
  try {
    const due = await getOrgsDueForVisibilityRun(db);
    for (const { orgId, intervalMs } of due) {
      await enqueueAeoVisibilityRun(orgId, db, intervalMs);
    }
  } catch (err) {
    // Non-fatal: drain other job types; log in non-prod for visibility.
    if (env.NODE_ENV !== "production") {
      console.warn("[jobs/worker] visibility-run enqueue scan error (continuing)", err);
    }
  }

  // Nightly demo reset — deduped to one per UTC day by its idempotency key, so
  // enqueueing on every tick is safe.
  try {
    const { enqueueDailyDemoReset } = await import("@/features/demo/jobs");
    await enqueueDailyDemoReset(db);
  } catch (err) {
    if (env.NODE_ENV !== "production") {
      console.warn("[jobs/worker] demo reset enqueue error (continuing)", err);
    }
  }

  const stats = await runPendingJobs({ database: db });
  return Response.json(stats);
}

/** Vercel Cron Jobs always use GET (platform requirement); delegate to POST handler.
 * Security (timingSafeEqual + length guard + secret required) is enforced inside regardless of verb.
 * Direct browser/other GET without valid CRON_SECRET still 401s.
 */
export async function GET(req: Request): Promise<Response> {
  return POST(req);
}
