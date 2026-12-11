import { and, eq, isNull } from "drizzle-orm";
import { defaults } from "@/lib/config/defaults";
import "server-only";

import { env } from "@/lib/config/env";
import { type Db, db as defaultDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { sendTemplateEmail } from "@/lib/email/send";
import { registerJobHandler } from "@/lib/jobs/handlers";
import { enqueue } from "@/lib/jobs/queue";
import type { JobHandler } from "@/lib/jobs/types";
import { deleteOrgPrefix } from "@/lib/storage/r2";
import type { AppContext } from "@/lib/tenancy/context";
import { recordAudit } from "./audit";

/**
 * Org deletion lifecycle (blueprint Phase 9b): soft-delete with a grace
 * window, then a hard-delete cascade job that leaves ZERO org rows and an
 * empty `org/{orgId}/` R2 prefix. The job is state-based (golden rule 7):
 * it re-reads the organization row and acts on deleted_at, never on payload
 * claims — cancelling during the grace window always wins.
 */

declare module "@/lib/jobs/types" {
  interface JobPayloads {
    /** Org id comes from the job ROW (rule 7) — the payload stays empty. */
    "org.hard-delete": Record<string, never>;
  }
}

const GRACE_MS = defaults.lifecycle.deletionGraceDays * 24 * 60 * 60 * 1000;

export function hardDeleteIdempotencyKey(orgId: string): string {
  return `org:hard-delete:${orgId}`;
}

export function hardDeleteAfter(deletedAt: Date): Date {
  return new Date(deletedAt.getTime() + GRACE_MS);
}

/**
 * Owner-only (callers gate via orgAction "org:delete"). Sets deleted_at and
 * schedules the cascade at now + grace. Idempotent: a second request keeps
 * the original clock and dedupes the job on its idempotency key.
 */
export async function requestOrgDeletion(
  ctx: AppContext,
  database: Db = defaultDb,
): Promise<{ deleteAfter: Date }> {
  const now = new Date();
  await database
    .update(schema.organization)
    .set({ deletedAt: now, deletionRequestedBy: ctx.member.id })
    .where(and(eq(schema.organization.id, ctx.org.id), isNull(schema.organization.deletedAt)));

  const [org] = await database
    .select({ deletedAt: schema.organization.deletedAt, name: schema.organization.name })
    .from(schema.organization)
    .where(eq(schema.organization.id, ctx.org.id));
  const deletedAt = org?.deletedAt ?? now;
  const deleteAfter = hardDeleteAfter(deletedAt);

  await enqueue(
    {
      orgId: ctx.org.id,
      type: "org.hard-delete",
      payload: {},
      idempotencyKey: hardDeleteIdempotencyKey(ctx.org.id),
      runAt: deleteAfter,
    },
    database,
  );
  await recordAudit(
    {
      orgId: ctx.org.id,
      actorMemberId: ctx.member.id,
      action: "org.deletion_requested",
      target: ctx.org.id,
      meta: { deleteAfter: deleteAfter.toISOString() },
    },
    database,
  );

  // Out-of-band notification (consent + audit trail; the real safety is the
  // recoverable grace window). Best-effort — never blocks the request.
  try {
    await sendTemplateEmail(ctx.user.email, "deletion-scheduled", {
      organizationName: org?.name ?? ctx.org.slug,
      deleteAfter: new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(deleteAfter),
      cancelUrl: `${env.NEXT_PUBLIC_APP_URL}/app/${ctx.org.slug}/settings/general`,
    });
  } catch (err) {
    console.error("deletion-scheduled email failed", err);
  }

  return { deleteAfter };
}

/**
 * Clears the soft-delete marker and cancels the scheduled cascade. The job is
 * marked dead and its idempotency key is freed so a later re-request can
 * enqueue a fresh job (the unique index would otherwise dedupe forever).
 * A concurrently RUNNING job is safe regardless: the handler re-checks
 * deleted_at and no-ops once it is null.
 */
export async function cancelOrgDeletion(ctx: AppContext, database: Db = defaultDb): Promise<void> {
  await database
    .update(schema.organization)
    .set({ deletedAt: null, deletionRequestedBy: null })
    .where(eq(schema.organization.id, ctx.org.id));
  await database
    .update(schema.jobs)
    .set({
      status: "dead",
      lastError: "cancelled: org deletion revoked during grace window",
      idempotencyKey: null,
      updatedAt: new Date(),
    })
    // Free the key for ANY status — if a runner already claimed the job
    // (status='running'), a status='pending' filter would match 0 rows and leave
    // the unique key set forever, so a later re-request silently dedupes to no
    // job. The handler still re-checks the marker and no-ops the in-flight run.
    .where(eq(schema.jobs.idempotencyKey, hardDeleteIdempotencyKey(ctx.org.id)));
  await recordAudit(
    {
      orgId: ctx.org.id,
      actorMemberId: ctx.member.id,
      action: "org.deletion_cancelled",
      target: ctx.org.id,
    },
    database,
  );
}

/**
 * Force an org PAST its grace window and schedule its hard-delete to run NOW.
 * Shared by immediate workspace erasure (confirm.ts) and by the user scrub when
 * it inherits a LIVE org the departing user solely owns. All DB-only, so it is
 * safe to call inside a confirm-consume transaction. The job's later
 * hardDeleteOrgCore passes its grace check because deletedAt is backdated.
 */
export async function expediteOrgHardDelete(
  orgId: string,
  actorUserId: string | null,
  database: Db,
): Promise<void> {
  const past = new Date(Date.now() - (GRACE_MS + 24 * 60 * 60 * 1000));
  await database
    .update(schema.organization)
    .set({ deletedAt: past, deletionRequestedBy: actorUserId })
    .where(eq(schema.organization.id, orgId));
  // Reuse a scheduled hard-delete job if one exists (the key is unique); else
  // insert a fresh one. Update-first avoids a unique conflict inside the tx.
  const key = hardDeleteIdempotencyKey(orgId);
  const expedited = await database
    .update(schema.jobs)
    .set({
      status: "pending",
      runAt: new Date(),
      lockedAt: null,
      lockedBy: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.jobs.idempotencyKey, key));
  if (expedited.rowsAffected === 0) {
    await database.insert(schema.jobs).values({
      orgId,
      type: "org.hard-delete",
      payload: {},
      idempotencyKey: key,
      runAt: new Date(),
    });
  }
}

/** Injectable storage seam — tests record calls instead of hitting R2. */
export interface LifecycleStorage {
  deleteOrgPrefix(orgId: string): Promise<number>;
}

const realStorage: LifecycleStorage = { deleteOrgPrefix };

export type HardDeleteOutcome =
  | { outcome: "skipped"; reason: "org-missing" | "deletion-cancelled" }
  | { outcome: "grace-pending"; deleteAfter: Date }
  | { outcome: "deleted"; rows: Record<string, number>; storageObjects: number };

/**
 * The cascade core (split out so tests inject storage and call it via a
 * re-registered handler). Order matters for idempotent retries:
 * 1. Re-check state from the ROW: org exists, deleted_at set, grace elapsed.
 * 2. Purge the R2 prefix FIRST — once the org row is gone a retry would
 *    short-circuit at step 1 and never clean storage.
 * 3. One transaction deletes every org-scoped row: domain tables, control
 *    tables, audit trail, the org's jobs (including this one), then the
 *    organization row last. legacy webhook_events are KEPT (no org_id). The final audit row is written before the organization
 *    delete per spec, then removed with the rest — the durable completion
 *    evidence is the structured console line.
 */
export async function hardDeleteOrgCore(
  database: Db,
  orgId: string,
  storage: LifecycleStorage = realStorage,
  now: Date = new Date(),
): Promise<HardDeleteOutcome> {
  const [org] = await database
    .select()
    .from(schema.organization)
    .where(eq(schema.organization.id, orgId));
  if (!org) return { outcome: "skipped", reason: "org-missing" };
  const deletedAt = org.deletedAt;
  if (!deletedAt) return { outcome: "skipped", reason: "deletion-cancelled" };

  const deleteAfter = hardDeleteAfter(deletedAt);
  if (now.getTime() < deleteAfter.getTime()) {
    return { outcome: "grace-pending", deleteAfter };
  }

  const storageObjects = await storage.deleteOrgPrefix(orgId);

  const rows: Record<string, number> = {};
  await database.transaction(async (tx) => {
    // Domain tables (data plane). AEO first (cascades from visibility/runs -> queries/cites etc).
    rows.aeo_citations = (
      await tx.delete(schema.aeoCitations).where(eq(schema.aeoCitations.orgId, orgId))
    ).rowsAffected;
    rows.aeo_llm_responses = (
      await tx.delete(schema.aeoLlmResponses).where(eq(schema.aeoLlmResponses.orgId, orgId))
    ).rowsAffected;
    rows.aeo_visibility_runs = (
      await tx.delete(schema.aeoVisibilityRuns).where(eq(schema.aeoVisibilityRuns.orgId, orgId))
    ).rowsAffected;
    rows.aeo_queries = (
      await tx.delete(schema.aeoQueries).where(eq(schema.aeoQueries.orgId, orgId))
    ).rowsAffected;
    rows.aeo_competitors = (
      await tx.delete(schema.aeoCompetitors).where(eq(schema.aeoCompetitors.orgId, orgId))
    ).rowsAffected;
    rows.aeo_ai_configs = (
      await tx.delete(schema.aeoAiConfigs).where(eq(schema.aeoAiConfigs.orgId, orgId))
    ).rowsAffected;

    rows.notes = (await tx.delete(schema.notes).where(eq(schema.notes.orgId, orgId))).rowsAffected;
    rows.chat_messages = (
      await tx.delete(schema.chatMessages).where(eq(schema.chatMessages.orgId, orgId))
    ).rowsAffected;
    rows.chat_threads = (
      await tx.delete(schema.chatThreads).where(eq(schema.chatThreads.orgId, orgId))
    ).rowsAffected;
    rows.notifications = (
      await tx.delete(schema.notifications).where(eq(schema.notifications.orgId, orgId))
    ).rowsAffected;
    rows.confirmation_tokens = (
      await tx.delete(schema.confirmationTokens).where(eq(schema.confirmationTokens.orgId, orgId))
    ).rowsAffected;
    // Control tables (legacy webhook_events stay, no org_id).
    rows.usage_events = (
      await tx.delete(schema.usageEvents).where(eq(schema.usageEvents.orgId, orgId))
    ).rowsAffected;
    rows.external_batches = (
      await tx.delete(schema.externalBatches).where(eq(schema.externalBatches.orgId, orgId))
    ).rowsAffected;
    rows.invitation = (
      await tx.delete(schema.invitation).where(eq(schema.invitation.organizationId, orgId))
    ).rowsAffected;
    rows.member = (
      await tx.delete(schema.member).where(eq(schema.member.organizationId, orgId))
    ).rowsAffected;
    // Final audit row before the org delete (spec), then the whole trail goes
    // with the org — the zero-rows guarantee includes audit_events.
    await tx.insert(schema.auditEvents).values({
      orgId,
      actorMemberId: null,
      action: "org.hard_deleted",
      target: orgId,
      meta: { requestedByMemberId: org.deletionRequestedBy, deletedAt: deletedAt.toISOString() },
    });
    rows.audit_events =
      (await tx.delete(schema.auditEvents).where(eq(schema.auditEvents.orgId, orgId)))
        .rowsAffected - 1; // exclude the just-written completion row
    // All org jobs, including THIS one — the runner's completion update
    // becomes a harmless no-op on the missing row.
    rows.jobs = (await tx.delete(schema.jobs).where(eq(schema.jobs.orgId, orgId))).rowsAffected;
    rows.organization = (
      await tx.delete(schema.organization).where(eq(schema.organization.id, orgId))
    ).rowsAffected;
  });

  console.info(
    `[lifecycle] org hard-delete complete org=${orgId} slug=${org.slug} storageObjects=${storageObjects} rows=${JSON.stringify(rows)}`,
  );
  return { outcome: "deleted", rows, storageObjects };
}

/** Handler factory — tests re-register with a fake storage recorder. */
export function createOrgHardDeleteHandler(
  storage: LifecycleStorage = realStorage,
): JobHandler<"org.hard-delete"> {
  return async ({ db, job }) => {
    const result = await hardDeleteOrgCore(db, job.orgId, storage);
    if (result.outcome === "grace-pending") {
      // Fired early (clock drift / manual requeue): back to sleep until the
      // grace window actually ends — a continuation, not a retry.
      return { reschedule: { runAt: result.deleteAfter } };
    }
    return undefined;
  };
}

registerJobHandler("org.hard-delete", createOrgHardDeleteHandler());
