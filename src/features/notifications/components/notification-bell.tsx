"use client";

import { Bell, CreditCard, ShieldCheck, Sparkles, TrendingDown } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { markAllNotificationsRead, markNotificationRead } from "@/features/notifications/actions";
import type { NotificationType } from "@/lib/db/schema";
import type { SerializedNotification } from "@/lib/notifications";
import { RelativeTime } from "@/shared/components";
import { Button } from "@/shared/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";
import { cn } from "@/shared/lib/utils";

const ICON: Record<NotificationType, typeof Bell> = {
  "member.role_changed": ShieldCheck,
  "note.summarized": Sparkles,
  "billing.payment_failed": CreditCard,
  "aeo.visibility_dropped": TrendingDown,
};

/**
 * Resolves a stored notification href to a live link. The stored value is the
 * SLUG-LESS suffix (the path after `/app/{slug}`, e.g. `/settings/members`), so
 * a workspace handle rename never breaks old rows — the CURRENT slug is
 * prepended at render. Dual-mode for back-compat: a legacy full `/app/...` path
 * is used as-is; null falls back to the inbox.
 */
function notificationHref(raw: string | null, orgSlug: string): string {
  const base = `/app/${orgSlug}`;
  if (!raw) return `${base}/notifications`;
  if (raw.startsWith("/app/")) return raw;
  return `${base}${raw.startsWith("/") ? raw : `/${raw}`}`;
}

/** A single notification row — shared by the bell popover and the full page. */
export function NotificationItem({
  item,
  orgSlug,
  onRead,
  onReadFailed,
}: {
  item: SerializedNotification;
  orgSlug: string;
  onRead?: (id: string) => void;
  /** Called so the parent can revert its optimistic read state on failure. */
  onReadFailed?: (id: string) => void;
}) {
  const Icon = ICON[item.type] ?? Bell;
  const unread = item.readAt === null;
  const href = notificationHref(item.href, orgSlug);

  return (
    <Link
      href={href}
      onClick={() => {
        if (unread) {
          onRead?.(item.id);
          // The server action settles to a typed result ({ ok: false } on
          // failure) instead of throwing — so check it, surface the error, and
          // let the parent revert its optimistic state (F40). The .catch also
          // covers a network-level rejection of the action call itself.
          markNotificationRead(orgSlug, { id: item.id })
            .then((res) => {
              if (!res.ok) {
                onReadFailed?.(item.id);
                toast.error(res.error || "Couldn't mark the notification as read.");
              }
            })
            .catch(() => {
              onReadFailed?.(item.id);
              toast.error("Couldn't mark the notification as read.");
            });
        }
      }}
      className={cn(
        "flex items-start gap-3 px-3 py-2.5 transition-colors hover:bg-muted/60",
        unread && "bg-muted/40",
      )}
    >
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border bg-card text-muted-foreground">
        <Icon className="size-3.5" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm", unread && "font-medium")}>{item.title}</span>
        {item.body ? (
          <span className="mt-0.5 block text-xs text-muted-foreground">{item.body}</span>
        ) : null}
        <RelativeTime
          date={item.createdAt}
          className="mt-0.5 block text-xs text-muted-foreground"
        />
      </span>
      {unread ? (
        <span aria-hidden className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" />
      ) : null}
    </Link>
  );
}

export function NotificationBell({
  orgSlug,
  initialUnread,
  initialItems,
  loadFailed = false,
}: {
  orgSlug: string;
  initialUnread: number;
  initialItems: SerializedNotification[];
  /** True when the server could not load notifications — renders an error state instead of "all caught up" (F40). */
  loadFailed?: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const safeInitialItems = Array.isArray(initialItems) ? initialItems : [];
  const [unread, setUnread] = useState(initialUnread ?? 0);
  const [items, setItems] = useState(safeInitialItems);
  const [, startTransition] = useTransition();

  // Reseed when the layout re-queries after a router.refresh().
  useEffect(() => setUnread(initialUnread ?? 0), [initialUnread]);
  useEffect(() => {
    const next = Array.isArray(initialItems) ? initialItems : [];
    setItems(next);
  }, [initialItems]);

  function optimisticRead(id: string) {
    setItems((prev) => {
      const p = Array.isArray(prev) ? prev : [];
      return p.map((n) =>
        n.id === id && !n.readAt ? { ...n, readAt: new Date().toISOString() } : n,
      );
    });
    setUnread((u) => Math.max(0, (typeof u === "number" ? u : 0) - 1));
  }

  /** Revert one optimistic read (the server rejected the mark-read). */
  function revertRead(id: string) {
    setItems((prev) => {
      const p = Array.isArray(prev) ? prev : [];
      return p.map((n) => (n.id === id ? { ...n, readAt: null } : n));
    });
    setUnread((u) => (typeof u === "number" ? u : 0) + 1);
  }

  function markAll() {
    const prevItems = items;
    const prevUnread = unread;
    setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
    setUnread(0);
    startTransition(async () => {
      // The action settles to { ok: false, error } instead of throwing — check
      // it, and on failure revert the optimistic state and tell the user (F40).
      try {
        const res = await markAllNotificationsRead(orgSlug, {});
        if (!res.ok) {
          setItems(prevItems);
          setUnread(prevUnread);
          toast.error(res.error || "Couldn't mark notifications as read.");
          return;
        }
        router.refresh();
      } catch {
        setItems(prevItems);
        setUnread(prevUnread);
        toast.error("Couldn't mark notifications as read.");
      }
    });
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="relative"
          aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        >
          <Bell className="size-4" strokeWidth={1.75} />
          {unread > 0 ? (
            <span
              aria-hidden
              className="absolute -right-0.5 -top-0.5 grid min-w-4 place-items-center rounded-full bg-primary px-1 text-xs font-medium text-primary-foreground ring-2 ring-background"
            >
              {unread > 9 ? "9+" : unread}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0" role="dialog" aria-label="Notifications">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-medium">Notifications</p>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 px-2 text-xs"
            disabled={unread === 0 || loadFailed}
            onClick={markAll}
          >
            Mark all read
          </Button>
        </div>

        {loadFailed ? (
          <div className="flex flex-col items-center gap-2 px-3 py-8 text-center">
            <p className="text-sm text-muted-foreground">Couldn't load notifications.</p>
            <Button
              variant="outline"
              size="sm"
              className="h-7 px-3 text-xs"
              onClick={() => router.refresh()}
            >
              Try again
            </Button>
          </div>
        ) : (Array.isArray(items) ? items : []).length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-muted-foreground">
            You're all caught up.
          </p>
        ) : (
          // Native scroll, not Radix ScrollArea: max-h on the ScrollArea ROOT does
          // not constrain its viewport, so the list rendered full-height under the
          // footer with no scrollbar. 65dvh keeps the popover on-screen on laptops.
          <div className="max-h-[min(24rem,65dvh)] overflow-y-auto overscroll-contain">
            <ul className="divide-y">
              {items.map((item) => (
                <li key={item.id}>
                  <NotificationItem
                    item={item}
                    orgSlug={orgSlug}
                    onRead={optimisticRead}
                    onReadFailed={revertRead}
                  />
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="border-t px-3 py-2">
          <Link
            href={`/app/${orgSlug}/notifications`}
            onClick={() => setOpen(false)}
            className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            View all notifications
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}
