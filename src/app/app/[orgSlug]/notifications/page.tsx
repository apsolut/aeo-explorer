import { BellOff, CloudAlert } from "lucide-react";
import { NotificationItem } from "@/features/notifications/components/notification-bell";
import { NotificationsMarkAll } from "@/features/notifications/components/notifications-mark-all";
import { NotificationsRetry } from "@/features/notifications/components/notifications-retry";
import {
  listNotifications,
  type SerializedNotification,
  serializeNotification,
} from "@/lib/notifications";
import { getAppContext } from "@/lib/tenancy";
import { EmptyState, ErrorBoundary, PageHeader } from "@/shared/components";

export default async function NotificationsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);
  // Distinguish "couldn't load" from "genuinely empty" — never render a load
  // failure as an empty inbox (F40).
  let items: SerializedNotification[] = [];
  let loadFailed = false;
  try {
    items = (await listNotifications(ctx, 50)).map(serializeNotification);
  } catch {
    loadFailed = true;
  }
  const hasUnread = items.some((n) => n.readAt === null);

  return (
    <div className="flex w-full max-w-6xl flex-col gap-4">
      <PageHeader
        title="Notifications"
        description="Role changes, visibility alerts, and note summaries for this workspace."
        actions={hasUnread ? <NotificationsMarkAll orgSlug={orgSlug} /> : undefined}
      />
      <ErrorBoundary>
        {loadFailed ? (
          <EmptyState
            icon={<CloudAlert />}
            title="Couldn't load notifications"
            description="Something went wrong on our end. Please try again."
            action={<NotificationsRetry />}
          />
        ) : items.length === 0 ? (
          <EmptyState
            icon={<BellOff />}
            title="No notifications yet"
            description="You'll be notified here when a teammate's role changes, a payment fails, or a note summary is ready."
          />
        ) : (
          <ul className="divide-y overflow-hidden rounded-lg border bg-card">
            {items.map((item) => (
              <li key={item.id}>
                <NotificationItem item={item} orgSlug={orgSlug} />
              </li>
            ))}
          </ul>
        )}
      </ErrorBoundary>
    </div>
  );
}
