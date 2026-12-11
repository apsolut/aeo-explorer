import { redirect } from "next/navigation";
import { OnboardingWizard } from "@/features/onboarding/components/onboarding-wizard";
import { redirectIfOnboarded } from "@/lib/auth/onboarding-gate";
import { listUserOrganizations } from "@/lib/tenancy";

export default async function OnboardingPage() {
  const session = await redirectIfOnboarded();

  // The personal org auto-created on sign-up is what we set up here.
  // Use tenancy listUserOrganizations — user-scoped, no raw db import or cross-org.
  let org: { slug: string; name: string } | undefined;
  try {
    const orgs = await listUserOrganizations(session.user.id);
    const activeOrgId = session.session.activeOrganizationId;
    const active = activeOrgId ? orgs.find((o) => o.id === activeOrgId) : undefined;
    const pick = active ?? orgs[0];
    if (pick) org = { slug: pick.slug, name: pick.name };
  } catch {} // SEC-30: best-effort org prefetch for wizard (listUserOrgs control-plane path); Turso remote safe.
  // No org yet for this authenticated user: hand off to /app, which restores the
  // personal-workspace invariant (ensurePersonalOrg) and routes back here once it
  // exists. Never redirect an authenticated user to sign-in — that loops, since the
  // sign-in page bounces logged-in users straight back into the app.
  if (!org) redirect("/app");

  return (
    <OnboardingWizard
      name={session.user.name}
      email={session.user.email}
      orgSlug={org.slug}
      orgName={org.name}
    />
  );
}
