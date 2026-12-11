import { Suspense } from "react";
import packageJson from "../../../../package.json";
import { NotificationBell } from "@/features/notifications/components/notification-bell";
import { AccountPendingDeletionPanel } from "@/features/settings/components/account-pending-deletion-panel";
import { PendingDeletionPanel } from "@/features/settings/components/pending-deletion-panel";
import { isAdminEmail } from "@/lib/auth/admin";
import { requireOnboarded } from "@/lib/auth/onboarding-gate";
import { getUserPendingDeletion, hardDeleteAfter } from "@/lib/lifecycle";
import {
  countUnread,
  listNotifications,
  type SerializedNotification,
  serializeNotification,
} from "@/lib/notifications";
import { can, getAppContext, listUserOrganizations } from "@/lib/tenancy";
import { OrgSwitcher } from "@/shared/components/app-shell/org-switcher";
import { SidebarNav } from "@/shared/components/app-shell/sidebar-nav";
import { UserMenu } from "@/shared/components/app-shell/user-menu";
import { WelcomeTour } from "@/features/tour/welcome-tour";
import { getTourDone } from "@/lib/auth/tour";
import { Wordmark } from "@/shared/components/growth/logo";
import { ModeToggle } from "@/shared/components/theme/mode-toggle";

/**
 * Authenticated shell (blueprint Phase 3). Authorization happens HERE via
 * getAppContext — the middleware only did an optimistic cookie sniff.
 * Phase 9b: a workspace inside its deletion grace window replaces children
 * with the scheduled-for-deletion panel (owners can cancel from it).
 */
export default async function OrgLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  await requireOnboarded(`/app/${orgSlug}`); // not-onboarded users go to /onboarding first
  const ctx = await getAppContext(orgSlug);
  // Drives nav visibility only — the page and the action enforce it too.
  const canManageKeys = can(ctx.member.role, "aeo:manage-keys");
  // Same rule as the /admin layout (discoverability only — /admin re-checks).
  const isPlatformAdmin = isAdminEmail(ctx.user.email);

  // The account gate takes precedence over the workspace gate: if YOUR account is
  // scheduled for deletion, no workspace surface is reachable — only cancel.
  const accountDeletion = await getUserPendingDeletion(ctx.user.id).catch(() => null);
  if (accountDeletion) {
    return (
      <AccountPendingDeletionPanel
        email={ctx.user.email}
        scheduledFor={new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(
          hardDeleteAfter(accountDeletion),
        )}
      />
    );
  }

  // Welcome tour: shown once per user, completion stored server-side (features/tour).
  const tourDone = await getTourDone(ctx.user.id).catch(() => true);

  let orgs: Awaited<ReturnType<typeof listUserOrganizations>> = [];
  try {
    orgs = await listUserOrganizations(ctx.user.id);
  } catch {
    orgs = [];
  }

  // A soft-deleted workspace shows only the deletion panel — skip the queries
  // (the bell is not rendered in that state, so we never fabricate unread=0).
  // A load FAILURE is recorded instead of being coerced to an empty inbox, so
  // the bell can say "couldn't load" rather than "all caught up" (F40).
  let unread = 0;
  let recent: SerializedNotification[] = [];
  let notificationsFailed = false;
  if (!ctx.org.pendingDeletion) {
    try {
      const [u, r] = await Promise.all([
        countUnread(ctx),
        listNotifications(ctx, 8).then((rows) => rows.map(serializeNotification)),
      ]);
      unread = u;
      recent = r;
    } catch {
      notificationsFailed = true;
    }
  }

  const content = ctx.org.pendingDeletion ? (
    <PendingDeletionPanel
      scheduledFor={new Intl.DateTimeFormat("en-US", { dateStyle: "long" }).format(
        hardDeleteAfter(ctx.org.pendingDeletion),
      )}
      canCancel={can(ctx.member.role, "org:delete")}
    />
  ) : (
    children
  );

  return (
    <div className="flex min-h-dvh w-full bg-background">
      <aside className="hidden w-64 shrink-0 border-r bg-sidebar md:block">
        <div className="sticky top-0 flex h-dvh flex-col overflow-y-auto">
          {/* shrink-0: the nav can be taller than the viewport, and a flex child
              without it collapsed to the logo's height (logo touched the top edge). */}
          <div className="flex h-[72px] shrink-0 items-center border-b border-sidebar-border/60 px-5 pt-1">
            <Wordmark href={`/app/${ctx.org.slug}`} />
          </div>
          <SidebarNav
            orgSlug={ctx.org.slug}
            canManageKeys={canManageKeys}
            isPlatformAdmin={isPlatformAdmin}
          />
          <div className="mt-auto shrink-0 px-5 py-4 text-xs text-muted-foreground">
            Version {packageJson.version} · made by{" "}
            <a
              href="https://github.com/apsolut"
              target="_blank"
              rel="noreferrer"
              className="underline-offset-2 hover:text-foreground hover:underline"
            >
              apsolut
            </a>
          </div>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-16 shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background/90 px-3 py-2 backdrop-blur-md sm:px-6">
          <div className="flex min-w-0 items-center gap-1">
            {/* Mobile: full drawer menu (below md). */}
            <SidebarNav
              orgSlug={ctx.org.slug}
              compact
              canManageKeys={canManageKeys}
              isPlatformAdmin={isPlatformAdmin}
            />
            <OrgSwitcher orgs={orgs} activeSlug={ctx.org.slug} />
          </div>
          <div className="flex items-center gap-1">
            {ctx.org.pendingDeletion ? null : (
              <NotificationBell
                orgSlug={ctx.org.slug}
                initialUnread={unread}
                initialItems={recent}
                loadFailed={notificationsFailed}
              />
            )}
            <ModeToggle />
            <UserMenu name={ctx.user.name} email={ctx.user.email} orgSlug={ctx.org.slug} />
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          {content}
        </main>
      </div>
      {ctx.org.pendingDeletion ? null : (
        <Suspense fallback={null}>
          <WelcomeTour orgSlug={ctx.org.slug} autoStart={!tourDone} />
        </Suspense>
      )}
    </div>
  );
}
