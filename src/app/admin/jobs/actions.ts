"use server";

import { revalidatePath } from "next/cache";

import { getAdminActor } from "@/lib/auth/admin";
import { listRecentDeadJobs, requeueDeadJobs } from "@/lib/jobs/runner";

/**
 * Platform-admin job actions. Like the directory actions, each one re-checks the
 * ADMIN_EMAILS allowlist itself: a server action is a plain POST endpoint and the
 * /admin layout gate does not protect it.
 */

type ActionResult = { ok: true; detail?: string } | { ok: false; error: string };

const MAX_REQUEUE_ALL = 500;

/** Put specific dead jobs back to `pending` (attempts reset). Non-dead ids are ignored. */
export async function adminRequeueDeadJobs(ids: string[]): Promise<ActionResult> {
  const actor = await getAdminActor();
  if (!actor) return { ok: false, error: "Not authorized." };

  const clean = Array.isArray(ids)
    ? [...new Set(ids.filter((id) => typeof id === "string" && id.trim()).map((id) => id.trim()))]
    : [];
  if (clean.length === 0) return { ok: false, error: "No jobs selected." };
  if (clean.length > MAX_REQUEUE_ALL) return { ok: false, error: "Too many jobs at once." };

  try {
    const n = await requeueDeadJobs(clean);
    console.info(`[admin] requeued dead jobs count=${n} by=${actor.email}`);
    revalidatePath("/admin");
    return n > 0
      ? { ok: true, detail: `${n} job${n === 1 ? "" : "s"} queued to run again.` }
      : { ok: false, error: "Those jobs are no longer dead — nothing to retry." };
  } catch (err) {
    console.error("[admin] requeue failed", err);
    return { ok: false, error: "Retry failed — see server logs." };
  }
}

/** Retry every currently-dead job (capped at 500 per click). */
export async function adminRequeueAllDeadJobs(): Promise<ActionResult> {
  const actor = await getAdminActor();
  if (!actor) return { ok: false, error: "Not authorized." };

  try {
    const dead = await listRecentDeadJobs(MAX_REQUEUE_ALL);
    if (dead.length === 0) return { ok: false, error: "No dead jobs to retry." };
    const n = await requeueDeadJobs(dead.map((j) => j.id));
    console.info(`[admin] requeued ALL dead jobs count=${n} by=${actor.email}`);
    revalidatePath("/admin");
    return { ok: true, detail: `${n} job${n === 1 ? "" : "s"} queued to run again.` };
  } catch (err) {
    console.error("[admin] requeue-all failed", err);
    return { ok: false, error: "Retry failed — see server logs." };
  }
}
