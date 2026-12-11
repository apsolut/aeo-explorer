import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/auth";
import { postAuthPath } from "@/lib/auth/oauth-resume";
import SignInForm from "./sign-in-form";

export default async function SignInPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  // Production-grade server redirect for logged-in users (fast, no form flash, reliable for E2E).
  // Respects ?next (consent, invite, …) and resumes MCP authorize when Better Auth
  // bounced here with client_id + redirect_uri and no next.
  const sp: Record<string, string | string[] | undefined> = (await searchParams) ?? {};
  const rawNext = Array.isArray(sp.next) ? (sp.next[0] ?? undefined) : sp.next;
  const target = postAuthPath(sp, rawNext);

  // Defensive: on fresh Turso (or empty local.db) the "session" table may not exist yet.
  // Better Auth throws on the SELECT. We catch so the sign-in form can still render.
  // After you run `pnpm db:migrate` (against your remote Turso) this try is a no-op.
  let session = null;
  try {
    session = await auth.api.getSession({ headers: await headers() });
  } catch (e) {
    // Expected before first migrate on a fresh DB. Log only server-side.
    console.error("[sign-in] getSession failed (DB not migrated yet?)", (e as Error).message);
  }
  if (session) {
    redirect(target);
  }
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
