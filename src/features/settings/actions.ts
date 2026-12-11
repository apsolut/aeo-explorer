"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth/auth";
import { flags } from "@/lib/config/flags";
import { rateLimit } from "@/lib/rate-limit/fixed-window";

import { assertCan } from "@/lib/tenancy";
import { type ActionResult, orgAction } from "@/shared/lib/action";
import { db } from "@/lib/db/client";
import { BRAND_VOICES } from "@/lib/db/schema";
import * as schema from "@/lib/db/schema";
import { AEO_CADENCES } from "@/features/aeo/lib/constants";
import { saveDefaultScanCadence } from "@/features/aeo/scan-schedule";
import { isProtectedOrg } from "@/features/aeo/lib/demo-orgs";
import { UserFacingError } from "@/lib/tenancy/errors";

/**
 * Settings server actions (Phase 3). Every action goes through orgAction
 * (golden rule 3); control-plane mutations are delegated to Better Auth's
 * server API so plugin invariants (slug uniqueness, role rules, invitation
 * lifecycle) stay in one place.
 */

export const updateAccount = orgAction(
  z.object({ name: z.string().trim().min(1).max(100) }),
  "content:write", // own-account edit is a write; every role may (audit fix)
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`settings:write:${orgId}`, { limit: 20, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for settings. Please wait a minute.");
    }
    await auth.api.updateUser({ body: { name: input.name }, headers: await headers() });
    return { name: input.name };
  },
);

export const updateOrganization = orgAction(
  z.object({
    name: z.string().trim().min(1).max(100).optional(),
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9](?:[a-z0-9-]{1,46})[a-z0-9]$/, "Use 3-48 chars: a-z, 0-9, hyphens")
      .optional(),
    logo: z.url().optional(),
    /** How this workspace names the brand it tracks — see BRAND_VOICES. */
    brandVoice: z.enum(BRAND_VOICES).optional(),
  }),
  "org:update",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`settings:write:${orgId}`, { limit: 10, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for org updates. Please wait a minute.");
    }
    try {
      const updated = await auth.api.updateOrganization({
        body: {
          organizationId: ctx.org.id,
          data: {
            name: input.name,
            slug: input.slug,
            logo: input.logo,
            ...(input.brandVoice ? { brandVoice: input.brandVoice } : {}),
          },
        },
        headers: await headers(),
      });
      try {
        const base = `/app/${ctx.org.slug}`;
        revalidatePath(`${base}/settings/general`);
        revalidatePath(base);
      } catch {} // SEC-30: best-effort reval; control-plane (direct db + getAppContext), Turso remote ok
      return { slug: updated?.slug ?? ctx.org.slug };
    } catch (err) {
      // Constraint-backed handle uniqueness mapped to a friendly error (rule 10).
      if (err instanceof Error && /slug|unique/i.test(err.message)) {
        throw new Error("This handle is already in use.");
      }
      throw err;
    }
  },
);

export const inviteMember = orgAction(
  z.object({ email: z.email(), role: z.enum(["member", "admin"]) }),
  "members:invite",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    // Handing out admin is owner-only: an admin minting more admins would let
    // privilege spread sideways with no owner in the loop. Everyone else lands
    // as a member, which is the intended level for demo participants.
    if (input.role === "admin") {
      assertCan(ctx, "members:invite-admin");
    }
    if (!(await rateLimit(`members:invite:${orgId}`, { limit: 10, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for invites. Please wait a minute.");
    }
    try {
      await auth.api.createInvitation({
        body: { email: input.email, role: input.role, organizationId: ctx.org.id },
        headers: await headers(),
      });
    } catch (err) {
      const raw = String((err as { message?: unknown })?.message ?? err ?? "").toLowerCase();
      if (raw.includes("rate") || raw.includes("too many") || raw.includes("429")) {
        throw new Error("Too many requests. Please wait a minute before trying again.");
      }
      if (
        raw.includes("already") ||
        raw.includes("exists") ||
        raw.includes("duplicate") ||
        raw.includes("pending")
      ) {
        throw new Error("Invitation already sent to that email or user is already a member.");
      }
      throw err;
    }
    const { recordAudit } = await import("@/lib/lifecycle");
    await recordAudit({
      orgId: ctx.org.id,
      actorMemberId: ctx.member.id,
      action: "member.invited",
      target: input.email,
      meta: { role: input.role },
    });
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/settings/members`);
    } catch {} // SEC-30: best-effort reval; control-plane (direct db + getAppContext), Turso remote ok
    return { invited: input.email };
  },
);

export const cancelInvitation = orgAction(
  z.object({ invitationId: z.string().min(1) }),
  "members:invite",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`members:invite:${orgId}`, { limit: 10, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for invites. Please wait a minute.");
    }
    // Use the lib tenancy helper for scoped verification (single source, isolation
    // contract). Treat missing-or-cross-org as success (idempotent UX, no leak).
    const { invitationBelongsToOrg } = await import("@/lib/tenancy");
    if (!(await invitationBelongsToOrg(ctx, input.invitationId))) {
      return { cancelled: input.invitationId };
    }
    await auth.api.cancelInvitation({
      body: { invitationId: input.invitationId },
      headers: await headers(),
    });
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/settings/members`);
    } catch {} // SEC-30: best-effort reval; control-plane (direct db + getAppContext), Turso remote ok
    return { cancelled: input.invitationId };
  },
);

export const removeMember = orgAction(
  z.object({ memberId: z.string().min(1) }),
  "members:remove",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`members:manage:${orgId}`, { limit: 10, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for member management. Please wait a minute.");
    }
    // Isolation guard (defense-in-depth, matching cancelInvitation).
    const { memberBelongsToOrg } = await import("@/lib/tenancy");
    if (!(await memberBelongsToOrg(ctx, input.memberId))) {
      return { removed: input.memberId };
    }
    // Extra defensive: never remove owners via this path (UI already hides; BA may allow cross-role).
    const target = await db
      .select({ role: schema.member.role })
      .from(schema.member)
      .where(eq(schema.member.id, input.memberId))
      .limit(1);
    if (target[0]?.role === "owner") {
      throw new Error(
        "Owners cannot be removed. Transfer ownership or delete the workspace instead.",
      );
    }
    await auth.api.removeMember({
      body: { memberIdOrEmail: input.memberId, organizationId: ctx.org.id },
      headers: await headers(),
    });
    const { recordAudit } = await import("@/lib/lifecycle");
    await recordAudit({
      orgId: ctx.org.id,
      actorMemberId: ctx.member.id,
      action: "member.removed",
      target: input.memberId,
    });
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/settings/members`);
    } catch {} // SEC-30: best-effort reval; control-plane (direct db + getAppContext), Turso remote ok
    return { removed: input.memberId };
  },
);

export const changeMemberRole = orgAction(
  z.object({ memberId: z.string().min(1), role: z.enum(["member", "admin", "owner"]) }),
  "members:remove", // base gate (owner+admin); owner-promote uses stricter "members:promote-owner" assertCan inside (SEC-16)
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`members:manage:${orgId}`, { limit: 10, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for member management. Please wait a minute.");
    }
    // Isolation guard (defense-in-depth, matching cancelInvitation).
    const { memberBelongsToOrg } = await import("@/lib/tenancy");
    if (!(await memberBelongsToOrg(ctx, input.memberId))) {
      return { memberId: input.memberId, role: input.role };
    }
    // Owner promotion uses dedicated RBAC entry (SEC-16) instead of inline.
    if (input.role === "owner") {
      assertCan(ctx, "members:promote-owner");
    }
    if (input.role === "admin") {
      assertCan(ctx, "members:invite-admin");
    }

    await auth.api.updateMemberRole({
      body: { memberId: input.memberId, role: input.role, organizationId: ctx.org.id },
      headers: await headers(),
    });
    const { recordAudit } = await import("@/lib/lifecycle");
    await recordAudit({
      orgId: ctx.org.id,
      actorMemberId: ctx.member.id,
      action: "member.role_changed",
      target: input.memberId,
      meta: { role: input.role },
    });
    // Notify the member whose role changed (NOT the acting admin). updateMemberRole
    // above has already verified input.memberId belongs to this org (notifyMember's
    // contract). notifyMemberNow uses the lib-local db so this feature never
    // imports the raw client (golden rule 1).
    const { notifyMemberNow } = await import("@/lib/notifications");
    await notifyMemberNow(ctx.org.id, input.memberId, {
      type: "member.role_changed",
      title: `Your role is now ${input.role}`,
      // Slug-LESS suffix — the renderer prepends the current slug at display.
      href: "/settings/members",
    });
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/settings/members`);
    } catch {} // SEC-30: best-effort reval; control-plane (direct db + getAppContext), Turso remote ok
    return { memberId: input.memberId, role: input.role };
  },
);

/**
 * Phase 9b danger zone: soft-delete the workspace (30-day grace, then the
 * hard-delete cascade job). Owner-only via the org:delete gate.
 */
export const requestWorkspaceDeletion = orgAction(
  z.object({}),
  "org:delete",
  async (_input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`org:delete:${orgId}`, { limit: 3, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for deletion requests. Please wait a minute.");
    }
    const { requestOrgDeletion } = await import("@/lib/lifecycle");
    const { deleteAfter } = await requestOrgDeletion(ctx);
    return { deleteAfter: deleteAfter.toISOString() };
  },
);

/** Revoke a pending workspace deletion during the grace window (owner-only). */
export const cancelWorkspaceDeletion = orgAction(
  z.object({}),
  "org:delete",
  async (_input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`org:delete:${orgId}`, { limit: 3, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for deletion requests. Please wait a minute.");
    }
    const { cancelOrgDeletion } = await import("@/lib/lifecycle");
    await cancelOrgDeletion(ctx);
    return { cancelled: true };
  },
);

/**
 * Phase 9b data export (GDPR portability): queues the org.export job — one
 * per org per day via its idempotency key. Admin+ (org:update); the download
 * link is emailed to the workspace owner, never returned to the caller.
 */
export const requestWorkspaceExport = orgAction(z.object({}), "org:update", async (_input, ctx) => {
  const orgId = ctx.org.id;
  if (!(await rateLimit(`org:export:${orgId}`, { limit: 2, windowMs: 24 * 60 * 60 * 1000 }))) {
    throw new Error("Rate limit exceeded for exports (once per day per org).");
  }
  const { requestOrgExport } = await import("@/lib/lifecycle");
  return await requestOrgExport(ctx);
});

/**
 * Account-lifecycle actions are SESSION-scoped, not org-scoped: the target is
 * always the signed-in user, and they must stay reachable even for a user who
 * has been removed from every workspace during their grace window (an orgAction
 * would 404 with no membership). Authorization is simply "you are signed in" —
 * you can only ever act on your own account.
 */
async function withSessionUser<O>(
  fn: (user: { id: string; email: string }) => Promise<O>,
): Promise<ActionResult<O>> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return { ok: false, error: "You must be signed in." };
  return { ok: true, data: await fn({ id: session.user.id, email: session.user.email }) };
}

/**
 * Phase 9b account deletion — SCHEDULED + reversible. Refusal (sole owner of live
 * workspaces) comes back as data, not a thrown error, so the client can render
 * the slug list.
 */
export async function requestAccountDeletion() {
  return withSessionUser(async (user) => {
    if (!(await rateLimit(`account:delete:${user.id}`, { limit: 3, windowMs: 60 * 60 * 1000 }))) {
      throw new Error("Rate limit exceeded for account deletion requests. Please wait.");
    }
    const { requestUserDeletion, SoleOwnerError } = await import("@/lib/lifecycle");
    try {
      const { deleteAfter } = await requestUserDeletion({ userId: user.id, email: user.email });
      return {
        scheduled: true as const,
        deleteAfter: deleteAfter.toISOString(),
        soleOwnedSlugs: [] as string[],
      };
    } catch (err) {
      if (err instanceof SoleOwnerError) {
        return {
          scheduled: false as const,
          deleteAfter: null as string | null,
          soleOwnedSlugs: err.slugs,
        };
      }
      throw err;
    }
  });
}

/** Revoke a pending account deletion during the grace window (self-only). */
export async function cancelAccountDeletion() {
  return withSessionUser(async (user) => {
    const { cancelUserDeletion } = await import("@/lib/lifecycle");
    await cancelUserDeletion(user.id);
    return { cancelled: true };
  });
}

/**
 * IMMEDIATE account erasure (GDPR Art.17) — bypasses the grace window, so it's
 * the higher-friction tier: this only ARMS the email-token second factor; the
 * scrub happens when the user opens the emailed /confirm link. Sole-owner refusal
 * comes back as data (same as the scheduled path).
 */
export async function requestAccountImmediateErase() {
  return withSessionUser(async (user) => {
    if (!(await rateLimit(`account:erase:${user.id}`, { limit: 3, windowMs: 60 * 60 * 1000 }))) {
      throw new Error("Rate limit exceeded for account erase requests. Please wait.");
    }
    const { accountDeletionBlockers } = await import("@/lib/lifecycle");
    const blockers = await accountDeletionBlockers(user.id);
    if (blockers.length > 0) {
      return { sent: false as const, soleOwnedSlugs: blockers };
    }
    const { requestConfirmedAction } = await import("@/lib/confirm-actions");
    await requestConfirmedAction({
      userId: user.id,
      email: user.email,
      orgId: null,
      action: "account.immediate-erase",
      params: {},
    });
    return { sent: true as const, soleOwnedSlugs: [] as string[] };
  });
}

/**
 * IMMEDIATE workspace erasure (GDPR Art.17) — owner-only, bypasses the grace
 * window. Arms the email-token second factor; the cascade runs when the owner
 * opens the emailed /confirm link.
 */
export const requestWorkspaceImmediateErase = orgAction(
  z.object({}),
  "org:delete",
  async (_input, ctx) => {
    const { requestConfirmedAction } = await import("@/lib/confirm-actions");
    await requestConfirmedAction({
      userId: ctx.user.id,
      email: ctx.user.email,
      orgId: ctx.org.id,
      action: "org.immediate-erase",
      params: { orgId: ctx.org.id },
    });
    return { sent: true };
  },
);

const createOrgSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

/**
 * "New organization" flow — flag-gated (hidden while personal-mode only).
 * Not an orgAction: it creates the org, so there is no org context yet.
 */
export async function createOrganization(input: unknown) {
  if (!flags.newOrganization) {
    return { ok: false as const, error: "Creating organizations is not enabled yet." };
  }
  const parsed = createOrgSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false as const, error: "Invalid input" };
  }
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) {
    return { ok: false as const, error: "Not signed in." };
  }
  const { slugify } = await import("@/lib/auth/slugs");
  const created = await auth.api.createOrganization({
    body: { name: parsed.data.name, slug: slugify(parsed.data.name) },
    headers: requestHeaders,
  });
  return { ok: true as const, data: { slug: created?.slug } };
}

/**
 * Server action wrapper for accepting org invite (SEC-15).
 * Performs server-side email binding check against the current session user
 * BEFORE delegating to better-auth acceptInvitation. Prevents any user with
 * a leaked invitationId from joining under a mismatched email.
 * Uses control-plane db (invitation not org feature table; no getOrgDb).
 * Returns ActionResult shape for consistent client handling.
 */
export async function acceptInvitation(
  invitationId: string,
): Promise<ActionResult<{ joinedOrgId: string | null }>> {
  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session?.user?.email) {
    return { ok: false as const, error: "You must be signed in to accept an invitation." };
  }

  // Load invitation directly (pre-membership; not org-scoped). Check status/expiry too.
  const rows = await db
    .select({
      email: schema.invitation.email,
      status: schema.invitation.status,
      expiresAt: schema.invitation.expiresAt,
    })
    .from(schema.invitation)
    .where(eq(schema.invitation.id, invitationId))
    .limit(1);
  const inv = rows[0];
  if (!inv) {
    return { ok: false as const, error: "Invitation not found." };
  }
  if (inv.status !== "pending") {
    return { ok: false as const, error: "Invitation is no longer pending." };
  }
  if (inv.expiresAt.getTime() < Date.now()) {
    return { ok: false as const, error: "Invitation has expired." };
  }
  if (inv.email.toLowerCase() !== session.user.email.toLowerCase()) {
    return {
      ok: false as const,
      error: "Invitation email does not match your account. Sign in with the invited address.",
    };
  }

  // Email matches: delegate.
  try {
    const acceptData = await auth.api.acceptInvitation({
      body: { invitationId },
      headers: requestHeaders,
    });
    const joinedOrgId =
      // biome-ignore lint/suspicious/noExplicitAny: better-auth shape
      (acceptData as any)?.member?.organizationId ??
      // biome-ignore lint/suspicious/noExplicitAny: better-auth shape
      (acceptData as any)?.invitation?.organizationId ??
      null;
    return { ok: true as const, data: { joinedOrgId } };
  } catch (_err) {
    // Map to generic (consistent with action pipeline); real error logged by caller or BA.
    return {
      ok: false as const,
      error: "Unable to accept invitation. It may be expired or already used.",
    };
  }
}

/** Grants are user-scoped. Must stay reachable if the current workspace is pending deletion. */
export async function revokeOauthClient(input: { clientId: string; orgSlug?: string }) {
  const parsed = z
    .object({ clientId: z.string().min(1).max(200), orgSlug: z.string().optional() })
    .safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Invalid input" };
  try {
    return await withSessionUser(async (user) => {
      if (!(await rateLimit(`oauth:revoke:${user.id}`, { limit: 20, windowMs: 60_000 }))) {
        throw new Error("Rate limit exceeded. Please wait a minute.");
      }
      const { revokeUserClientGrant } = await import("@/lib/auth/oauth-grants");
      await revokeUserClientGrant(user.id, parsed.data.clientId);
      if (parsed.data.orgSlug) revalidatePath(`/app/${parsed.data.orgSlug}/settings/agents`);
      return { clientId: parsed.data.clientId };
    });
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Something went wrong.",
    };
  }
}

export async function revokeAllOauthClients(input: { orgSlug?: string } = {}) {
  try {
    return await withSessionUser(async (user) => {
      if (!(await rateLimit(`oauth:revoke:${user.id}`, { limit: 20, windowMs: 60_000 }))) {
        throw new Error("Rate limit exceeded. Please wait a minute.");
      }
      const { revokeUserOauthGrants } = await import("@/lib/auth/oauth-grants");
      await revokeUserOauthGrants(user.id);
      if (input.orgSlug) revalidatePath(`/app/${input.orgSlug}/settings/agents`);
      return { revoked: true as const };
    });
  } catch (err) {
    return {
      ok: false as const,
      error: err instanceof Error ? err.message : "Something went wrong.",
    };
  }
}

/**
 * Workspace default scan schedule (Settings → Workspace → Scan schedule).
 * Owner/admin only (org:update). Stored in organization.metadata — no migration.
 * With `applyToAll`, every existing query in THIS workspace is moved to the
 * chosen schedule in the same transaction.
 */
export const updateWorkspaceScanSchedule = orgAction(
  z.object({
    cadence: z.enum(AEO_CADENCES),
    applyToAll: z.boolean().optional().default(false),
  }),
  "org:update",
  async ({ cadence, applyToAll }, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`settings:write:${orgId}`, { limit: 10, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for org updates. Please wait a minute.");
    }
    if (isProtectedOrg(orgId)) {
      throw new UserFacingError("The shared showcase workspace keeps its scan schedule fixed.");
    }
    const result = await saveDefaultScanCadence(db, orgId, cadence, applyToAll);
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/settings/general`);
      revalidatePath(`${base}/monitor`);
      revalidatePath(base);
    } catch {} // best-effort revalidation
    return { ...result, appliedToAll: applyToAll };
  },
);
