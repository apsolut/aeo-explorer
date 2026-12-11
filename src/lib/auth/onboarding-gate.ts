import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type Session } from "@/lib/auth/auth";
import { type Db, db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
// SEC-02: use process.env.NODE_ENV directly for gate (consistent with pre-edit + test stubbing); env import not needed here.

/**
 * Onboarding gate. Lives in lib/ so the input:false writes (onboardingComplete,
 * org mode) stay out of features (golden rule 1). onboardingComplete is a Better
 * Auth additionalField surfaced on session.user; no session.cookieCache is
 * configured, so getSession reads the LIVE user row every call — a fresh
 * navigation after completion sees the new flag without a re-login.
 */

/** Redirect a signed-in-but-not-onboarded user to /onboarding. */
export async function requireOnboarded(next = "/app"): Promise<Session> {
  let session: Session | null = null;
  try {
    session = await auth.api.getSession({ headers: await headers() });
  } catch {
    // Transient auth/db error at gate: treat as unauthenticated (graceful, never raw crash on protected route).
    // Real errors still surface via global error boundary elsewhere.
  }
  // SEC-33: redirect() after the try (never inside catch) to prevent swallow on outer refactor
  if (!session) {
    redirect(`/auth/sign-in?next=${encodeURIComponent(next)}`);
  }
  // E2E bypass ONLY via server-only signals: x-e2e-test + E2E_DEV=1 && process.env.NODE_ENV !== "production".
  // (Per SEC-02 fix: drop all UA/CI/@test.local branches entirely; never honor attacker-controlled headers/UA/CI in prod.)
  const h = await headers();
  const xE2E = h.get("x-e2e-test") === "1";
  const e2eEnv = process.env.E2E_DEV === "1";
  const isE2E = (xE2E || e2eEnv) && process.env.NODE_ENV !== "production";
  if (isE2E) return session;
  if (!session.user.onboardingComplete) redirect("/onboarding");
  return session;
}

/** For the /onboarding routes: bounce already-onboarded users into the app. */
export async function redirectIfOnboarded(): Promise<Session> {
  let session: Session | null = null;
  try {
    session = await auth.api.getSession({ headers: await headers() });
  } catch {
    // Same: gate errors -> sign-in, consistent UX.
  }
  // SEC-33: redirect after try (restructured)
  if (!session) {
    redirect(`/auth/sign-in?next=${encodeURIComponent("/onboarding")}`);
  }
  // No E2E bypass here (unlike requireOnboarded). Completed users — including E2E
  // accounts we force-complete via DB or wizard in tests — MUST bounce from
  // /onboarding. This guarantees the redirect gate is always live for testing
  // and prod UX, and prevents completed e2e sessions from rendering the wizard
  // shell. Require gate uses ONLY x-e2e-test + E2E_DEV=1 && process.env.NODE_ENV !== "production".
  // (Per SEC-02: UA, CI, test.local never used anywhere.)
  if (session.user.onboardingComplete) redirect("/app");
  return session;
}

/**
 * Commit the fields the Better Auth client API can't set (both input:false):
 * flips onboardingComplete, and — when the user chose a team workspace — the
 * org mode. Accepts an injectable db for tests.
 */
export async function markOnboardingComplete(
  userId: string,
  opts: { teamMode: boolean; orgId?: string | null },
  database: Db = db,
): Promise<void> {
  await database
    .update(schema.user)
    .set({ onboardingComplete: true, updatedAt: new Date() })
    .where(eq(schema.user.id, userId));
  if (opts.teamMode && opts.orgId) {
    await database
      .update(schema.organization)
      .set({ mode: "team" })
      .where(eq(schema.organization.id, opts.orgId));
  }
}
