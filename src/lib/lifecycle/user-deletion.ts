import { and, eq, inArray, isNull, ne, or } from "drizzle-orm";
import "server-only";

import { env } from "@/lib/config/env";
import { type Db, db as defaultDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { sendTemplateEmail } from "@/lib/email/send";
import { registerJobHandler } from "@/lib/jobs/handlers";
import { enqueue } from "@/lib/jobs/queue";
import type { JobHandler } from "@/lib/jobs/types";
import { recordAudit } from "./audit";
import {
  expediteOrgHardDelete,
  hardDeleteAfter,
  hardDeleteOrgCore,
  type LifecycleStorage,
} from "./org-deletion";

/**
 * User account deletion (blueprint Phase 9b). Two tiers, mirroring the org
 * lifecycle:
 * - SCHEDULED + reversible (the default): requestUserDeletion sets a soft-delete
 *   marker and schedules a user.hard-delete job at now+grace; every app route
 *   then shows the pending-deletion gate so the user can cancel until the scrub
 *   runs. cancelUserDeletion reverts it.
 * - IMMEDIATE (GDPR Art.17 escape hatch, behind the email-token second factor):
 *   hardDeleteUserCore runs the scrub now.
 *
 * The scrub itself SCRUBS the user row, it does not delete it — authored content
 * stays org-owned via member_id with an anonymized display (husk, Art.17(3)).
 * Sessions and credential/OAuth rows are hard-deleted; memberships are removed
 * except in orgs the user solely owns (those ride the org's own cascade).
 */

declare module "@/lib/jobs/types" {
  interface JobPayloads {
    /** User id comes from the job ROW (job.userId, rule 7) — payload is empty. */
    "user.hard-delete": Record<string, never>;
  }
}

export class SoleOwnerError extends Error {
  readonly slugs: string[];

  constructor(slugs: string[]) {
    super(`User is the sole owner of: ${slugs.join(", ")}`);
    this.name = "SoleOwnerError";
    this.slugs = slugs;
  }
}

export interface DeleteUserResult {
  scrubbedEmail: string;
  removedMemberships: number;
  /** Sole-owned orgs whose membership the cascade (not this scrub) will remove. */
  retainedMembershipSlugs: string[];
}

interface SoleOwnership {
  memberId: string;
  role: string;
  orgId: string;
  orgSlug: string;
  orgDeletedAt: Date | null;
}

/**
 * Every membership where the user is the SOLE owner (live or already
 * soft-deleted), plus the full membership list — the basis for both the
 * deletion refusal (live sole-owned blocks) and the retain set.
 */
async function inspectMemberships(
  userId: string,
  database: Db,
): Promise<{ memberships: SoleOwnership[]; soleOwned: SoleOwnership[] }> {
  const memberships = await database
    .select({
      memberId: schema.member.id,
      role: schema.member.role,
      orgId: schema.organization.id,
      orgSlug: schema.organization.slug,
      orgDeletedAt: schema.organization.deletedAt,
    })
    .from(schema.member)
    .innerJoin(schema.organization, eq(schema.member.organizationId, schema.organization.id))
    .where(eq(schema.member.userId, userId));

  const soleOwned: SoleOwnership[] = [];
  for (const membership of memberships) {
    if (membership.role !== "owner") continue;
    const [other] = await database
      .select({ id: schema.member.id })
      .from(schema.member)
      .where(
        and(
          eq(schema.member.organizationId, membership.orgId),
          eq(schema.member.role, "owner"),
          ne(schema.member.userId, userId),
        ),
      )
      .limit(1);
    if (!other) soleOwned.push(membership);
  }
  return { memberships, soleOwned };
}

/** Slugs of LIVE orgs the user solely owns — these block account deletion. */
async function liveSoleOwnedSlugs(userId: string, database: Db): Promise<string[]> {
  const { soleOwned } = await inspectMemberships(userId, database);
  return soleOwned
    .filter((m) => m.orgDeletedAt === null)
    .map((m) => m.orgSlug)
    .sort();
}

/**
 * Public check: LIVE workspaces the user solely owns (empty = clear to delete).
 * Both the scheduled and immediate-erase request paths refuse when non-empty —
 * the user must delete or hand those over first.
 */
export function accountDeletionBlockers(
  userId: string,
  database: Db = defaultDb,
): Promise<string[]> {
  return liveSoleOwnedSlugs(userId, database);
}

export function hardDeleteUserIdempotencyKey(userId: string): string {
  return `user:hard-delete:${userId}`;
}

/** The current account-deletion marker (null = not scheduled). Feeds the gate. */
export async function getUserPendingDeletion(
  userId: string,
  database: Db = defaultDb,
): Promise<Date | null> {
  const [row] = await database
    .select({ deletionRequestedAt: schema.user.deletionRequestedAt })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  return row?.deletionRequestedAt ?? null;
}

/**
 * Request SCHEDULED account deletion. Refuses (SoleOwnerError) when the user
 * solely owns a LIVE org — they must delete or hand those over first. Otherwise
 * sets the soft-delete marker and schedules the scrub at now+grace. Idempotent:
 * a second request keeps the original clock and dedupes the job.
 */
export async function requestUserDeletion(
  params: { userId: string; email: string; actorUserId?: string },
  database: Db = defaultDb,
): Promise<{ deleteAfter: Date }> {
  const { userId, email } = params;
  const blockers = await liveSoleOwnedSlugs(userId, database);
  if (blockers.length > 0) throw new SoleOwnerError(blockers);

  const now = new Date();
  await database
    .update(schema.user)
    .set({
      deletionRequestedAt: now,
      deletionRequestedBy: params.actorUserId ?? userId,
      updatedAt: now,
    })
    .where(and(eq(schema.user.id, userId), isNull(schema.user.deletionRequestedAt)));

  const [row] = await database
    .select({ deletionRequestedAt: schema.user.deletionRequestedAt })
    .from(schema.user)
    .where(eq(schema.user.id, userId));
  const requestedAt = row?.deletionRequestedAt ?? now;
  const deleteAfter = hardDeleteAfter(requestedAt);

  await enqueue(
    {
      // org_id is NOT NULL; a user job has no org, so the userId is the filler
      // (user/org id namespaces never collide — see jobs.userId schema note).
      orgId: userId,
      userId,
      type: "user.hard-delete",
      payload: {},
      idempotencyKey: hardDeleteUserIdempotencyKey(userId),
      runAt: deleteAfter,
    },
    database,
  );

  // Best-effort notice + security alert (the real safety is the reversible
  // window). Never blocks the request.
  try {
    await sendTemplateEmail(email, "account-deletion-scheduled", {
      deleteAfter: new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(deleteAfter),
      cancelUrl: `${env.NEXT_PUBLIC_APP_URL}/app`,
    });
  } catch (err) {
    console.error("account-deletion-scheduled email failed", err);
  }

  return { deleteAfter };
}

/**
 * Clears the soft-delete marker and cancels the scheduled scrub. The job is
 * marked dead and its idempotency key freed so a later re-request can enqueue a
 * fresh one. A scrub that has not yet read the marker no-ops once it sees the
 * cleared value; a scrub already past its marker read this instant proceeds (a
 * sub-second window only at/after the grace deadline) — the cancel is not a hard
 * interrupt of an in-flight scrub.
 */
export async function cancelUserDeletion(userId: string, database: Db = defaultDb): Promise<void> {
  await database
    .update(schema.user)
    .set({ deletionRequestedAt: null, deletionRequestedBy: null, updatedAt: new Date() })
    .where(eq(schema.user.id, userId));
  await database
    .update(schema.jobs)
    .set({
      status: "dead",
      lastError: "cancelled: account deletion revoked during grace window",
      idempotencyKey: null,
      updatedAt: new Date(),
    })
    // Free the key for ANY status — a runner that already claimed the scrub
    // (status='running') would dodge a status='pending' filter and leave the
    // unique key set forever, silently deduping a later re-request to no job.
    .where(eq(schema.jobs.idempotencyKey, hardDeleteUserIdempotencyKey(userId)));
}

/**
 * The scrub core (used by the scheduled job AND the immediate-erase confirm
 * handler). Idempotent (rule 7): re-running re-applies the same anonymized
 * values and no-ops on already-dropped sessions/accounts/memberships. NEVER
 * throws on sole-ownership — the refusal lives in the request paths. A sole-owned
 * org instead rides its OWN hard-delete cascade: an already soft-deleted one is
 * left to its scheduled cascade, and a LIVE one (a co-owner left during the grace
 * window, slipping past the request-time refusal) is forced into its cascade now,
 * so the scrub never leaves an anonymized husk owning a reachable workspace.
 */
export async function hardDeleteUserCore(
  userId: string,
  database: Db = defaultDb,
): Promise<DeleteUserResult> {
  const { memberships, soleOwned } = await inspectMemberships(userId, database);

  // Any LIVE org this user solely owns gets cascaded now (its hard-delete removes
  // the retained membership below). Soft-deleted ones already have a cascade.
  for (const m of soleOwned) {
    if (m.orgDeletedAt === null) {
      await expediteOrgHardDelete(m.orgId, userId, database);
    }
  }

  const scrubbedEmail = `deleted-${userId}@deleted.invalid`;
  await database
    .update(schema.user)
    .set({
      name: "Deleted user",
      email: scrubbedEmail,
      emailVerified: false,
      image: null,
      lastActiveOrganizationId: null,
      updatedAt: new Date(),
    })
    .where(eq(schema.user.id, userId));

  await database.delete(schema.session).where(eq(schema.session.userId, userId));
  await database.delete(schema.account).where(eq(schema.account.userId, userId));
  const { revokeUserOauthGrants } = await import("@/lib/auth/oauth-grants");
  await revokeUserOauthGrants(userId, database);

  const retained = new Set(soleOwned.map((m) => m.orgId));
  let removedMemberships = 0;
  for (const membership of memberships) {
    if (retained.has(membership.orgId)) continue;
    const result = await database
      .delete(schema.member)
      .where(eq(schema.member.id, membership.memberId));
    removedMemberships += result.rowsAffected;
    await recordAudit(
      {
        orgId: membership.orgId,
        actorMemberId: membership.memberId,
        action: "member.left",
        target: membership.memberId,
        meta: { reason: "account-deleted" },
      },
      database,
    );
  }

  console.info(
    `[lifecycle] user account scrubbed user=${userId} removedMemberships=${removedMemberships} retained=${retained.size}`,
  );
  return {
    scrubbedEmail,
    removedMemberships,
    retainedMembershipSlugs: soleOwned.map((m) => m.orgSlug).sort(),
  };
}

/**
 * IMMEDIATE delete: refuse for live sole-owned orgs, then scrub now. Kept as the
 * synchronous primitive behind the immediate-erase confirm handler and exercised
 * directly by tests.
 */
export async function deleteUserAccount(
  userId: string,
  database: Db = defaultDb,
): Promise<DeleteUserResult> {
  const blockers = await liveSoleOwnedSlugs(userId, database);
  if (blockers.length > 0) throw new SoleOwnerError(blockers);
  return hardDeleteUserCore(userId, database);
}

/** Handler factory — the worker runs the scheduled scrub once grace elapses. */
export function createUserHardDeleteHandler(): JobHandler<"user.hard-delete"> {
  return async ({ db, job }) => {
    const userId = job.userId;
    if (!userId) return undefined; // malformed: nothing to scrub
    const [user] = await db
      .select({ deletionRequestedAt: schema.user.deletionRequestedAt })
      .from(schema.user)
      .where(eq(schema.user.id, userId));
    // State from the ROW (rule 7): cancelled mid-grace wins.
    if (!user) return undefined;
    const requestedAt = user.deletionRequestedAt;
    if (!requestedAt) return undefined; // deletion revoked → no-op
    const deleteAfter = hardDeleteAfter(requestedAt);
    if (Date.now() < deleteAfter.getTime()) {
      // Fired early (clock drift / manual requeue) — back to sleep.
      return { reschedule: { runAt: deleteAfter } };
    }
    await hardDeleteUserCore(userId, db);
    return undefined;
  };
}

registerJobHandler("user.hard-delete", createUserHardDeleteHandler());

// ─────────────────────────────────────────────────────────────────────────────
// Platform-admin purge (real row removal)
// ─────────────────────────────────────────────────────────────────────────────

/** Suffix of the anonymized husk email the GDPR scrub writes. */
export const SCRUBBED_EMAIL_SUFFIX = "@deleted.invalid";

export function isScrubbedUserEmail(email: string): boolean {
  return email.toLowerCase().endsWith(SCRUBBED_EMAIL_SUFFIX);
}

export interface PurgeUserResult {
  /** True when the target was an already-anonymized `deleted-*@deleted.invalid` husk. */
  wasScrubbed: boolean;
  /** Sole-owned workspaces hard-deleted inline (live ones expedited first). */
  deletedOrgSlugs: string[];
  /** Memberships removed from shared workspaces (content stays org-owned). */
  removedMemberships: number;
}

export class UserNotFoundError extends Error {
  constructor(userId: string) {
    super(`User not found: ${userId}`);
    this.name = "UserNotFoundError";
  }
}

/**
 * Platform-admin hard delete: removes the `user` row itself from the backend,
 * unlike the GDPR scrub (hardDeleteUserCore) which keeps an anonymized husk so
 * authored content in shared workspaces keeps a stable (anonymized) author.
 *
 * Runs as:
 * 1. Sole-owned workspaces: expedited (if still live) and hard-deleted inline,
 *    storage prefix included, so no ownerless workspace is left behind. Other
 *    members of such a workspace lose it, exactly as the admin's own
 *    "Delete workspace" action would do.
 * 2. One transaction:
 *    - shared-workspace memberships removed (+ `member.left` audit row, which
 *      keeps the member id, so the org's audit trail survives the user),
 *    - invitations the user sent, sessions, accounts (cascade FKs anyway),
 *    - OAuth/MCP tokens + consents, confirmation tokens, pending invitations
 *      addressed to the user's email, verification rows for that email,
 *    - OAuth clients registered by the user: owner set to null,
 *    - deletion markers the user requested on other accounts: cleared,
 *    - the user's own platform jobs (e.g. a scheduled user.hard-delete),
 *    - the user row.
 * Idempotent: purging a missing user throws UserNotFoundError; purging an
 * existing husk removes it.
 */
export async function purgeUserAccount(
  userId: string,
  database: Db = defaultDb,
  storage?: LifecycleStorage,
): Promise<PurgeUserResult> {
  const [target] = await database
    .select({ id: schema.user.id, email: schema.user.email })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  if (!target) throw new UserNotFoundError(userId);

  const { memberships, soleOwned } = await inspectMemberships(userId, database);

  const deletedOrgSlugs: string[] = [];
  for (const m of soleOwned) {
    // Backdate the marker (live or still inside its grace window) so the inline
    // cascade is never skipped as "grace-pending".
    await expediteOrgHardDelete(m.orgId, null, database);
    const outcome = storage
      ? await hardDeleteOrgCore(database, m.orgId, storage)
      : await hardDeleteOrgCore(database, m.orgId);
    if (outcome.outcome === "deleted") deletedOrgSlugs.push(m.orgSlug);
  }

  const soleOwnedIds = new Set(soleOwned.map((m) => m.orgId));
  const shared = memberships.filter((m) => !soleOwnedIds.has(m.orgId));
  const email = target.email.toLowerCase();
  let removedMemberships = 0;

  await database.transaction(async (tx) => {
    for (const membership of shared) {
      // The workspace may have been removed concurrently; only audit if it exists.
      const [org] = await tx
        .select({ id: schema.organization.id })
        .from(schema.organization)
        .where(eq(schema.organization.id, membership.orgId))
        .limit(1);
      const result = await tx
        .delete(schema.member)
        .where(eq(schema.member.id, membership.memberId));
      removedMemberships += result.rowsAffected;
      if (org) {
        await recordAudit(
          {
            orgId: membership.orgId,
            actorMemberId: null,
            action: "member.left",
            target: membership.memberId,
            meta: { reason: "account-deleted-by-admin" },
          },
          tx as unknown as Db,
        );
      }
    }

    await tx.delete(schema.invitation).where(eq(schema.invitation.inviterId, userId));
    if (!isScrubbedUserEmail(email)) {
      await tx
        .delete(schema.invitation)
        .where(
          and(eq(schema.invitation.email, target.email), eq(schema.invitation.status, "pending")),
        );
    }
    await tx.delete(schema.session).where(eq(schema.session.userId, userId));
    await tx.delete(schema.account).where(eq(schema.account.userId, userId));
    await tx.delete(schema.oauthAccessToken).where(eq(schema.oauthAccessToken.userId, userId));
    await tx.delete(schema.oauthRefreshToken).where(eq(schema.oauthRefreshToken.userId, userId));
    await tx.delete(schema.oauthConsent).where(eq(schema.oauthConsent.userId, userId));
    await tx
      .update(schema.oauthClient)
      .set({ userId: null })
      .where(eq(schema.oauthClient.userId, userId));
    await tx.delete(schema.confirmationTokens).where(eq(schema.confirmationTokens.userId, userId));
    await tx
      .delete(schema.verification)
      .where(
        or(eq(schema.verification.identifier, target.email), eq(schema.verification.value, userId)),
      );
    await tx
      .update(schema.user)
      .set({ deletionRequestedBy: null })
      .where(eq(schema.user.deletionRequestedBy, userId));
    await tx
      .update(schema.organization)
      .set({ deletionRequestedBy: null })
      .where(eq(schema.organization.deletionRequestedBy, userId));
    await tx.delete(schema.jobs).where(eq(schema.jobs.userId, userId));

    const memberIds = memberships.map((m) => m.memberId);
    if (memberIds.length > 0) {
      // Retained sole-owned memberships are gone with their org; this is a no-op
      // for them and a safety net if an org cascade was skipped.
      await tx.delete(schema.member).where(inArray(schema.member.id, memberIds));
    }

    await tx.delete(schema.user).where(eq(schema.user.id, userId));
  });

  console.info(
    `[lifecycle] user purged by admin user=${userId} husk=${isScrubbedUserEmail(target.email)} deletedOrgs=${deletedOrgSlugs.length} removedMemberships=${removedMemberships}`,
  );

  return {
    wasScrubbed: isScrubbedUserEmail(target.email),
    deletedOrgSlugs: deletedOrgSlugs.sort(),
    removedMemberships,
  };
}
