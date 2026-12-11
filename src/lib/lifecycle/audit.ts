import "server-only";

import { desc, eq } from "drizzle-orm";
import { type Db, db as defaultDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import type { AppContext } from "@/lib/tenancy/context";

/**
 * Thin audit-log writer + reader (Phase 9b). Control-plane: callable only
 * inside lib/ and from server actions via the lifecycle barrel. Actions are a
 * closed union so the log stays greppable and the UI can trust the strings.
 */
export const AUDIT_ACTIONS = [
  "member.invited",
  "member.removed",
  "member.role_changed",
  "member.left",
  "billing.plan_changed",
  "billing.payment_failed",
  "org.deletion_requested",
  "org.deletion_cancelled",
  "org.hard_deleted",
  "export.requested",
  "export.completed",
  "confirm.requested",
  "confirm.consumed",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditEventInput {
  orgId: string;
  /** Acting member id; null for system/job actors (webhooks, workers). */
  actorMemberId?: string | null;
  action: AuditAction;
  /** What was acted on — an email, member id, object key, org id. */
  target?: string | null;
  meta?: Record<string, unknown> | null;
}

export async function recordAudit(input: AuditEventInput, database: Db = defaultDb) {
  await database.insert(schema.auditEvents).values({
    orgId: input.orgId,
    actorMemberId: input.actorMemberId ?? null,
    action: input.action,
    target: input.target ?? null,
    meta: input.meta ?? null,
  });
}

export interface AuditLogRow {
  id: string;
  action: string;
  target: string | null;
  meta: Record<string, unknown> | null;
  createdAt: Date;
  actorMemberId: string | null;
  /** Joined display name; null when the actor was the system or has left. */
  actorName: string | null;
  actorEmail: string | null;
}

/**
 * Owner/admin settings read (ctx-scoped like every tenant query, golden
 * rule 2 spirit — audit_events is control-plane, so the query lives here in
 * lib/ rather than behind getOrgDb). Newest first.
 */
export async function listAuditEvents(
  ctx: AppContext,
  limit = 200,
  database: Db = defaultDb,
): Promise<AuditLogRow[]> {
  try {
    return await database
      .select({
        id: schema.auditEvents.id,
        action: schema.auditEvents.action,
        target: schema.auditEvents.target,
        meta: schema.auditEvents.meta,
        createdAt: schema.auditEvents.createdAt,
        actorMemberId: schema.auditEvents.actorMemberId,
        actorName: schema.user.name,
        actorEmail: schema.user.email,
      })
      .from(schema.auditEvents)
      .leftJoin(schema.member, eq(schema.auditEvents.actorMemberId, schema.member.id))
      .leftJoin(schema.user, eq(schema.member.userId, schema.user.id))
      .where(eq(schema.auditEvents.orgId, ctx.org.id))
      .orderBy(desc(schema.auditEvents.createdAt), desc(schema.auditEvents.id))
      .limit(limit);
  } catch {
    return [];
  }
}
