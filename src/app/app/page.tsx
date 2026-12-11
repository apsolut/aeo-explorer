import { desc, eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { AccountPendingDeletionPanel } from "@/features/settings/components/account-pending-deletion-panel";
import { SignOutLink } from "@/features/onboarding/components/sign-out-link";
import { requireOnboarded } from "@/lib/auth/onboarding-gate";
import { getUserPendingDeletion, hardDeleteAfter } from "@/lib/lifecycle";
import { listUserOrganizations } from "@/lib/tenancy";
import { auth } from "@/lib/auth/auth";
import { ensurePersonalOrg } from "@/lib/auth/create-auth";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { ErrorBoundary } from "@/shared/components";

/**
 * Workspace resolver: /app → the user's active workspace. Sign-in/up land
 * here so nobody has to know their org slug. No session → sign-in (the
 * middleware already short-circuits the cookieless case).
 */
export default async function AppIndexPage() {
  // Gate first: unauthenticated -> sign-in, not-onboarded -> /onboarding.
  const session = await requireOnboarded();

  // Account scheduled for deletion: render the cancel gate HERE (not just in the
  // org layout) so a user removed from every workspace during their grace window
  // still has a session-scoped surface to keep their account. The cancel email
  // points at /app exactly so this catches the org-less case.
  const pendingDeletion = await getUserPendingDeletion(session.user.id).catch(() => null);
  if (pendingDeletion) {
    return (
      <ErrorBoundary>
        <AccountPendingDeletionPanel
          email={session.user.email}
          scheduledFor={new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(
            hardDeleteAfter(pendingDeletion),
          )}
        />
      </ErrorBoundary>
    );
  }

  // Prefer the session's active org; fall back to the latest-joined membership by createdAt.
  // This guarantees new invite acceptances (newest member row) win over personal signup org.
  // After deciding non-active pick, call setActive so future sign-ins and org switcher are correct.
  // listUserOrganizations for active lookup (control-plane, per-user); explicit query for latest.
  // Resolve the user's workspace. CRITICAL: redirect() signals by THROWING a
  // NEXT_REDIRECT error, so the success redirect MUST live OUTSIDE this try — a
  // catch around it would swallow the throw and fall through to the no-workspace
  // branch, ping-ponging /app ⇄ /auth/sign-in forever (an authenticated user sent
  // to the sign-in page is bounced straight back). Only the resolution runs here.
  let targetSlug: string | null = null;
  try {
    const orgs = await listUserOrganizations(session.user.id);
    const activeOrgId = session.session.activeOrganizationId;
    const active = activeOrgId ? orgs.find((o) => o.id === activeOrgId) : undefined;
    let pick = active ?? null;
    if (!pick && orgs.length > 0) {
      // Latest joined membership wins for post-accept flows and multi-org users.
      const latestRows = await db
        .select({
          id: schema.organization.id,
          slug: schema.organization.slug,
        })
        .from(schema.member)
        .innerJoin(schema.organization, eq(schema.member.organizationId, schema.organization.id))
        .where(eq(schema.member.userId, session.user.id))
        .orderBy(desc(schema.member.createdAt))
        .limit(1);
      const latest = latestRows[0];
      if (latest) {
        pick = orgs.find((o) => o.id === latest.id) || {
          id: latest.id,
          slug: latest.slug,
          name: "",
          mode: "team" as const,
        };
        // Persist as active (post-accept, post-onboard auto-land, sign-in restore).
        try {
          await auth.api.setActiveOrganization({
            body: { organizationId: latest.id },
            headers: await headers(),
          });
        } catch {
          // Non-fatal; current nav will still use the redirect slug.
        }
      }
    }
    targetSlug = pick?.slug ?? null;
  } catch {
    // Transient resolution error — fall through to self-heal below, never sign-in.
  }
  if (targetSlug) redirect(`/app/${targetSlug}`);

  // No workspace resolved. The app guarantees every user a personal workspace
  // (create-auth's session/user hooks); RESTORE that invariant here instead of
  // bouncing to sign-in. ensurePersonalOrg is idempotent — it returns the existing
  // org if one already exists (e.g. one just created in another tab/session), so a
  // stuck second session lands on the workspace the first session created.
  let healedSlug: string | null = null;
  try {
    const orgId = await ensurePersonalOrg(db, session.user.id);
    if (orgId) {
      const rows = await db
        .select({ slug: schema.organization.slug })
        .from(schema.organization)
        .where(eq(schema.organization.id, orgId))
        .limit(1);
      healedSlug = rows[0]?.slug ?? null;
      if (healedSlug) {
        try {
          await auth.api.setActiveOrganization({
            body: { organizationId: orgId },
            headers: await headers(),
          });
        } catch {
          // Non-fatal; the redirect slug still navigates correctly.
        }
      }
    }
  } catch {
    // fall through to the terminal panel
  }
  if (healedSlug) redirect(`/app/${healedSlug}`);

  // Could neither resolve nor create a workspace (e.g. the database is down).
  // Render a TERMINAL surface — never redirect to sign-in (that is the loop). The
  // user is authenticated; signing out and back in re-runs the org guarantee.
  return (
    <ErrorBoundary>
      <div className="mx-auto flex min-h-svh max-w-md flex-col items-center justify-center gap-4 p-8 text-center">
        <h1 className="text-lg font-semibold text-foreground">We couldn’t open a workspace</h1>
        <p className="text-sm text-muted-foreground">
          You’re signed in, but we couldn’t load or create a workspace right now. Please try again
          in a moment — if it keeps happening, sign out and sign back in.
        </p>
        <div className="text-sm text-muted-foreground">
          <SignOutLink />
        </div>
      </div>
    </ErrorBoundary>
  );
}
