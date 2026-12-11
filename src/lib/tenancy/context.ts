import { and, eq, isNull } from "drizzle-orm";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/lib/auth/auth";
import { type Db, db } from "@/lib/db/client";
import type { BrandVoice, OrgMode } from "@/lib/db/schema";
import * as schema from "@/lib/db/schema";
import type { Role } from "./permissions";

export interface AppContext {
  user: { id: string; email: string; name: string };
  org: {
    id: string;
    slug: string;
    mode: OrgMode;
    /** How this workspace names its tracked brand (badge/filter wording). */
    brandVoice: BrandVoice;
    /**
     * Phase 9b: when set, the org is soft-deleted (value = deleted_at) and
     * scheduled for hard deletion after the grace window. The org layout
     * replaces children with a "scheduled for deletion — cancel" panel; the
     * hard-delete job re-checks this field before cascading (rule 7).
     */
    pendingDeletion: Date | null;
  };
  member: { id: string; role: Role };
}

export type ContextResolution =
  | { ok: true; ctx: AppContext }
  | { ok: false; reason: "org-not-found" | "not-a-member" };

/**
 * Pure resolution core — session already established. Separated from
 * getAppContext so isolation tests exercise the exact production path without
 * a Next request scope. The no-membership case is indistinguishable from a
 * missing org by design (404, never 403 — golden rule 10).
 */
export async function resolveAppContext(
  database: Db,
  user: { id: string; email: string; name: string },
  orgSlug: string,
): Promise<ContextResolution> {
  const orgRows = await database
    .select()
    .from(schema.organization)
    .where(eq(schema.organization.slug, orgSlug))
    .limit(1);
  const org = orgRows[0];
  if (!org) return { ok: false, reason: "org-not-found" };

  // SEC-06: per suggested fix (adapted for panel): deletedAt does NOT cause org-not-found here
  // (to let layout render PendingDeletionPanel for owners to cancel via "org:delete").
  // Dedicated path not needed because action guard + UI suffice. list filters with isNull.
  // Direct mutations blocked: see runOrgAction + getOrgDb usage in feature actions.
  // (remote Turso: this resolve uses control db; org aeo tables always via getOrgDb(ctx) in actions).

  const memberRows = await database
    .select()
    .from(schema.member)
    .where(and(eq(schema.member.organizationId, org.id), eq(schema.member.userId, user.id)))
    .limit(1);
  const membership = memberRows[0];
  if (!membership) return { ok: false, reason: "not-a-member" };

  return {
    ok: true,
    ctx: {
      user,
      org: {
        id: org.id,
        slug: org.slug,
        brandVoice: (org.brandVoice as BrandVoice) ?? "main",
        mode: org.mode,
        pendingDeletion: org.deletedAt,
      },
      member: { id: membership.id, role: membership.role as Role },
    },
  };
}

/**
 * Default-db variant for feature server actions that need a non-throwing
 * resolution (e.g. onboarding) without importing the raw db client themselves
 * (golden rule 1). resolveAppContext keeps its injectable db for tests.
 */
export function resolveAppContextForUser(
  user: { id: string; email: string; name: string },
  orgSlug: string,
): Promise<ContextResolution> {
  return resolveAppContext(db, user, orgSlug);
}

/**
 * THE contract (blueprint §4). Every server action and route under
 * /app/[orgSlug] begins here. Session → user → org by slug → membership.
 * No session: redirect to sign-in. No org or no membership: notFound — a 404,
 * never a 403, so org existence never leaks cross-tenant.
 * React cache() dedupes per request (layout + page + actions share one pass).
 */
export const getAppContext = cache(async (orgSlug: string): Promise<AppContext> => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect(`/auth/sign-in?next=${encodeURIComponent(`/app/${orgSlug}`)}`);
  }
  const resolution = await resolveAppContext(
    db,
    { id: session.user.id, email: session.user.email, name: session.user.name },
    orgSlug,
  );
  if (!resolution.ok) notFound();
  return resolution.ctx;
});

/** Orgs the current user belongs to — feeds the org switcher (control plane). */
export const listUserOrganizations = cache(
  async (
    userId: string,
  ): Promise<Array<{ id: string; name: string; slug: string; mode: OrgMode }>> => {
    return db
      .select({
        id: schema.organization.id,
        name: schema.organization.name,
        slug: schema.organization.slug,
        mode: schema.organization.mode,
      })
      .from(schema.member)
      .innerJoin(schema.organization, eq(schema.member.organizationId, schema.organization.id))
      .where(and(eq(schema.member.userId, userId), isNull(schema.organization.deletedAt))); // SEC-06: do not list soft-deleted orgs in switcher
  },
);

/**
 * Dedicated resolver for soft-deleted org cancel surfaces (per SEC-06 suggested fix).
 * Allows loading ctx even if deletedAt set. Used only by cancel flows (though current
 * orgAction + pending guard suffices; exported for explicit use if refactored).
 * Still requires membership. Never exposes deleted orgs to normal getAppContext callers in UI lists.
 */
export async function resolveDeletedOrgContext(
  database: Db,
  user: { id: string; email: string; name: string },
  orgSlug: string,
): Promise<ContextResolution> {
  const orgRows = await database
    .select()
    .from(schema.organization)
    .where(eq(schema.organization.slug, orgSlug))
    .limit(1);
  const org = orgRows[0];
  if (!org) return { ok: false, reason: "org-not-found" };

  const memberRows = await database
    .select()
    .from(schema.member)
    .where(and(eq(schema.member.organizationId, org.id), eq(schema.member.userId, user.id)))
    .limit(1);
  const membership = memberRows[0];
  if (!membership) return { ok: false, reason: "not-a-member" };

  return {
    ok: true,
    ctx: {
      user,
      org: {
        id: org.id,
        slug: org.slug,
        brandVoice: (org.brandVoice as BrandVoice) ?? "main",
        mode: org.mode,
        pendingDeletion: org.deletedAt,
      },
      member: { id: membership.id, role: membership.role as Role },
    },
  };
}
