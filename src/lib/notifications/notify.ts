import { and, eq } from "drizzle-orm";
import { type Db, db } from "@/lib/db/client";
import type { NotificationType } from "@/lib/db/schema";
import * as schema from "@/lib/db/schema";

export interface NotifyPayload {
  type: NotificationType;
  title: string;
  body?: string | null;
  href?: string | null;
}

/**
 * Emit a notification (kit infrastructure). Takes a Db handle + SCALARS — never
 * an AppContext or a request payload — so it is callable from a job, a webhook,
 * or a transaction. Best-effort: a failing emit must never break the mutation
 * it rides on (same posture as the welcome-email / payment-failed-email paths).
 *
 * CONTRACT: the caller MUST have already verified that `recipientMemberId`
 * belongs to `orgId` — this does NOT check membership. Pass a row-derived id, or
 * one a prior org-scoped mutation validated (e.g. updateMemberRole). Feature
 * code that holds no Db handle should call `notifyMemberNow` instead.
 */
export async function notifyMember(
  database: Db,
  orgId: string,
  recipientMemberId: string,
  payload: NotifyPayload,
): Promise<void> {
  try {
    await database.insert(schema.notifications).values({
      orgId,
      recipientMemberId,
      type: payload.type,
      title: payload.title,
      body: payload.body ?? null,
      href: payload.href ?? null,
    });
  } catch (err) {
    console.error("notifyMember failed", err);
  }
}

/** Notify every OWNER member of the org (owners resolved live, never trusted). */
export async function notifyOrgOwners(
  database: Db,
  orgId: string,
  payload: NotifyPayload,
): Promise<void> {
  try {
    const owners = await database
      .select({ id: schema.member.id })
      .from(schema.member)
      .where(and(eq(schema.member.organizationId, orgId), eq(schema.member.role, "owner")));
    if (owners.length === 0) return;
    await database.insert(schema.notifications).values(
      owners.map((owner) => ({
        orgId,
        recipientMemberId: owner.id,
        type: payload.type,
        title: payload.title,
        body: payload.body ?? null,
        href: payload.href ?? null,
      })),
    );
  } catch (err) {
    console.error("notifyOrgOwners failed", err);
  }
}

/**
 * Default-db variant for FEATURE callers (server actions), which must not import
 * the raw db client (golden rule 1). Lib callers that already hold a handle —
 * jobs, webhooks, transactions — use notifyMember directly.
 */
export async function notifyMemberNow(
  orgId: string,
  recipientMemberId: string,
  payload: NotifyPayload,
): Promise<void> {
  await notifyMember(db, orgId, recipientMemberId, payload);
}
