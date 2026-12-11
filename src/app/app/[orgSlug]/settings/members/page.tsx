import { MembersPanel } from "@/features/settings/components/members-panel";
import { can, getAppContext, listOrgInvitations, listOrgMembers } from "@/lib/tenancy";
import { SectionHeading } from "@/shared/components";
import { ErrorBoundary } from "@/shared/components/feedback/error-boundary";

export default async function MembersSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);
  const [members, invitations] = await Promise.all([
    listOrgMembers(ctx).catch(() => []),
    listOrgInvitations(ctx).catch(() => []),
  ]);

  return (
    <section className="flex flex-col gap-4">
      <SectionHeading title="Members" />
      <ErrorBoundary>
        <MembersPanel
          members={members}
          invitations={invitations}
          canManage={can(ctx.member.role, "members:invite")}
          selfUserId={ctx.user.id}
        />
      </ErrorBoundary>
    </section>
  );
}
