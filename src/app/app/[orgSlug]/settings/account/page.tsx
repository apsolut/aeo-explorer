import { AccountDangerZone } from "@/features/settings/components/account-danger-zone";
import { AccountForm } from "@/features/settings/components/account-form";
import { defaults } from "@/lib/config/defaults";
import { getUserPendingDeletion, hardDeleteAfter } from "@/lib/lifecycle";
import { getAppContext } from "@/lib/tenancy";
import { ErrorBoundary, SectionHeading } from "@/shared/components";

export default async function AccountSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);
  const pendingDeletion = await getUserPendingDeletion(ctx.user.id).catch(() => null);
  const pendingDeleteAfter = pendingDeletion
    ? new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(
        hardDeleteAfter(pendingDeletion),
      )
    : null;
  return (
    <div className="flex flex-col gap-10">
      <ErrorBoundary>
        <section className="flex flex-col gap-4">
          <SectionHeading title="Account" />
          <AccountForm initialName={ctx.user.name} email={ctx.user.email} />
        </section>
        <section className="flex flex-col gap-4">
          <SectionHeading title="Danger zone" className="text-destructive" />
          <AccountDangerZone
            email={ctx.user.email}
            graceDays={defaults.lifecycle.deletionGraceDays}
            pendingDeleteAfter={pendingDeleteAfter}
          />
        </section>
      </ErrorBoundary>
    </div>
  );
}
