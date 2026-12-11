import { countThreads } from "@/features/chat/queries";
import { countNotes } from "@/features/example-notes/queries";
import { GettingStartedCard } from "@/features/onboarding/components/getting-started-card";
import { type AppContext, listOrgInvitations, listOrgMembers } from "@/lib/tenancy";

export interface GettingStartedStep {
  key: string;
  label: string;
  href: string;
  done: boolean;
}

/**
 * Post-onboarding nudge on the dashboard. Completion is DERIVED from existing
 * ctx-scoped queries — no new table, no per-step persistence. Auto-hides once
 * every step is done; dismissal is a client-only localStorage flag.
 */
export async function GettingStarted({ ctx }: { ctx: AppContext }) {
  const [notes, threads, members, invitations] = await Promise.all([
    countNotes(ctx).catch(() => 0),
    countThreads(ctx).catch(() => 0),
    listOrgMembers(ctx).catch(() => []),
    listOrgInvitations(ctx).catch(() => []),
  ]);

  const base = `/app/${ctx.org.slug}`;
  const steps: GettingStartedStep[] = [
    { key: "note", label: "Create your first note", href: `${base}/notes`, done: notes > 0 },
    { key: "chat", label: "Start a chat", href: `${base}/chat`, done: threads > 0 },
    {
      key: "invite",
      label: "Invite a teammate",
      href: `${base}/settings/members`,
      done: members.length > 1 || invitations.length > 0,
    },
  ];

  if (steps.every((s) => s.done)) return null; // nothing left to nudge
  return <GettingStartedCard orgId={ctx.org.id} steps={steps} />;
}
