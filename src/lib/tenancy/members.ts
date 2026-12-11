import "server-only";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import type { AppContext } from "./context";
import { can } from "./permissions";
import type { OrgInvitationRow, OrgMemberRow } from "./types";

/**
 * Control-plane reads for membership surfaces (settings/members).
 * member/invitation are control-plane tables — per the isolation-seam rules
 * they are queried here inside lib/, never via getOrgDb. Both reads take ctx
 * and filter by ctx.org.id like any tenant query.
 */

export type { OrgMemberRow } from "./types";

export async function listOrgMembers(ctx: AppContext): Promise<OrgMemberRow[]> {
  const rows = await db
    .select({
      memberId: schema.member.id,
      role: schema.member.role,
      userId: schema.user.id,
      name: schema.user.name,
      email: schema.user.email,
      joinedAt: schema.member.createdAt,
    })
    .from(schema.member)
    .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
    .where(eq(schema.member.organizationId, ctx.org.id));
  // SEC-08: restrict email to owner/admin only (mask to null for member role) — per suggested fix.
  // Omits PII from lowest-priv response shape. Type is string|null. UI shows "—" for null.
  const canSeeEmails = ctx.member.role === "owner" || ctx.member.role === "admin";
  return rows.map((r) => ({ ...r, email: canSeeEmails ? r.email : null }));
}

export type { OrgInvitationRow } from "./types";

export async function listOrgInvitations(ctx: AppContext): Promise<OrgInvitationRow[]> {
  if (!can(ctx.member.role, "members:invite")) return [];
  return db
    .select({
      id: schema.invitation.id,
      email: schema.invitation.email,
      role: schema.invitation.role,
      status: schema.invitation.status,
      expiresAt: schema.invitation.expiresAt,
    })
    .from(schema.invitation)
    .where(
      and(
        eq(schema.invitation.organizationId, ctx.org.id),
        eq(schema.invitation.status, "pending"),
      ),
    );
}

/**
 * Isolation guard for control-plane mutations on invitations.
 * Ensures the invitationId belongs to the caller's current org before
 * delegating to better-auth (which may not always thread orgId for cancel).
 * Used by cancelInvitation to prevent any theoretical cross-org action.
 */
export async function invitationBelongsToOrg(
  ctx: AppContext,
  invitationId: string,
): Promise<boolean> {
  const rows = await db
    .select({ organizationId: schema.invitation.organizationId })
    .from(schema.invitation)
    .where(eq(schema.invitation.id, invitationId))
    .limit(1);
  return rows[0]?.organizationId === ctx.org.id;
}

/**
 * Isolation guard for control-plane mutations on members (remove / role change).
 * Ensures the memberId belongs to the caller's current org before delegating
 * to better-auth. Mirrors invitationBelongsToOrg for symmetric no-cross-org.
 */
export async function memberBelongsToOrg(ctx: AppContext, memberId: string): Promise<boolean> {
  const rows = await db
    .select({ organizationId: schema.member.organizationId })
    .from(schema.member)
    .where(eq(schema.member.id, memberId))
    .limit(1);
  return rows[0]?.organizationId === ctx.org.id;
}
