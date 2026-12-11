"use client";

import {
  Activity,
  BarChart3,
  Bell,
  Bot,
  Cable,
  KeyRound,
  LayoutDashboard,
  Lightbulb,
  ListChecks,
  Menu,
  MessageSquare,
  Plug,
  Quote,
  ScrollText,
  Settings2,
  ShieldCheck,
  Users,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { isAskAiEnabled } from "@/lib/config/features";
import { LogoMark } from "@/shared/components/growth/logo";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/shared/components/ui/dialog";
import { cn } from "@/shared/lib/utils";

type NavItem = {
  href: string;
  label: string;
  icon: typeof Activity;
  exact?: boolean;
  /** Anchor for the welcome tour (features/tour). */
  tour?: string;
  /** Rendered muted with a small badge (still a link to its explanation page). */
  paused?: { badge: string; title: string };
};

/**
 * App navigation in plain words (DESIGN-SYSTEM.md §6.2). Every entry is a full page;
 * never a #section anchor. Routes keep their original paths so links and bookmarks work.
 */
const GROUPS = (
  base: string,
  canManageKeys: boolean,
  isPlatformAdmin: boolean,
): { label: string; items: NavItem[] }[] => [
  {
    label: "Insights",
    items: [
      { href: base, label: "Overview", icon: LayoutDashboard, exact: true, tour: "nav-overview" },
      { href: `${base}/monitor`, label: "Questions", icon: ListChecks, tour: "nav-questions" },
      {
        href: `${base}/competitors`,
        label: "Competitors",
        icon: UsersRound,
        tour: "nav-competitors",
      },
      { href: `${base}/citations`, label: "Sources", icon: Quote, tour: "nav-sources" },
      {
        href: `${base}/action-plans`,
        label: "Next steps",
        icon: Lightbulb,
        tour: "nav-next-steps",
      },
      { href: `${base}/visibility`, label: "Trends", icon: BarChart3 },
      { href: `${base}/models`, label: "AI engines", icon: Bot },
      { href: `${base}/activity`, label: "Activity", icon: Activity },
    ],
  },
  {
    label: "Tools",
    items: [
      // "Notes" is the starter kit's example feature, not part of AEO Explorer.
      // The route still exists; it is just
      // not advertised in the product nav.
      {
        href: `${base}/chat`,
        label: "Ask AI",
        icon: MessageSquare,
        // NEXT_PUBLIC_ENABLE_ASK_AI unset/false: visible but muted; the page explains MCP.
        ...(isAskAiEnabled()
          ? {}
          : {
              paused: {
                badge: "Use MCP",
                title: "Built-in Ask AI is turned off here. Connect your own AI with MCP.",
              },
            }),
      },
      { href: `${base}/mcp`, label: "MCP", icon: Cable },
      { href: `${base}/notifications`, label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Settings",
    items: [
      { href: `${base}/settings/general`, label: "Workspace", icon: Settings2 },
      { href: `${base}/settings/members`, label: "Team", icon: Users },
      { href: `${base}/settings/audit`, label: "Change log", icon: ScrollText },
      { href: `${base}/settings/agents`, label: "Connected apps", icon: Plug },
      // Provider credentials are owner/admin only; a member following this
      // link would land on an explanation instead of a page.
      ...(canManageKeys
        ? [{ href: `${base}/settings/ai-models`, label: "AI accounts", icon: KeyRound }]
        : []),
    ],
  },
  // Platform (not workspace) scope: only rendered for ADMIN_EMAILS members.
  ...(isPlatformAdmin
    ? [
        {
          label: "Platform",
          items: [
            { href: "/admin/directory", label: "Admin", icon: ShieldCheck },
            { href: "/admin/jobs", label: "Background jobs", icon: Activity },
          ],
        },
      ]
    : []),
];

function NavList({
  orgSlug,
  canManageKeys,
  isPlatformAdmin,
  idPrefix,
}: {
  orgSlug: string;
  canManageKeys: boolean;
  isPlatformAdmin: boolean;
  idPrefix: string;
}) {
  const pathname = usePathname();
  return (
    <div className="flex flex-col gap-6">
      {GROUPS(`/app/${orgSlug}`, canManageKeys, isPlatformAdmin).map((group) => (
        <div key={group.label} className="flex flex-col gap-1">
          <p className="px-3 pb-1 text-xs font-bold text-muted-foreground">{group.label}</p>
          {group.items.map((item) => {
            const active = item.exact ? pathname === item.href : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                data-tour={item.tour ? `${idPrefix}${item.tour}` : undefined}
                title={item.paused?.title}
                data-paused={item.paused ? "true" : undefined}
                className={cn(
                  "flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors focus-ring",
                  active
                    ? "bg-sidebar-accent font-bold text-sidebar-accent-foreground"
                    : item.paused
                      ? "font-medium text-muted-foreground/80 hover:bg-muted hover:text-muted-foreground"
                      : "font-medium text-sidebar-foreground/80 hover:bg-muted hover:text-sidebar-foreground",
                )}
              >
                <item.icon
                  aria-hidden="true"
                  className={cn(
                    "size-[18px] shrink-0",
                    active ? "text-primary" : "text-muted-foreground",
                    item.paused && !active && "opacity-60",
                  )}
                  strokeWidth={2}
                />
                <span className={cn("min-w-0 flex-1", item.paused && !active && "opacity-70")}>
                  {item.label}
                </span>
                {item.paused ? (
                  <span className="shrink-0 rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                    {item.paused.badge}
                    <span className="sr-only"> (built-in Ask AI paused)</span>
                  </span>
                ) : null}
              </Link>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** Full drawer menu for the app below md (replaces the old horizontal scroller). */
function MobileDrawer({
  orgSlug,
  canManageKeys,
  isPlatformAdmin,
}: {
  orgSlug: string;
  canManageKeys: boolean;
  isPlatformAdmin: boolean;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: close after navigating
  useEffect(() => setOpen(false), [pathname]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          className="md:hidden"
          aria-label="Open menu"
          data-tour="mobile-menu"
        >
          <Menu aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="top-0 left-0 grid h-dvh max-h-dvh w-[86vw] max-w-[20rem] translate-x-0 translate-y-0 content-start gap-5 overflow-y-auto rounded-none rounded-r-[24px] bg-sidebar p-4 pt-5 sm:max-w-[20rem] data-open:zoom-in-100 data-open:slide-in-from-left-8">
        <div className="flex items-center gap-2 px-2">
          <LogoMark />
          <DialogTitle className="text-base font-extrabold">AEO Explorer</DialogTitle>
        </div>
        <DialogDescription className="sr-only">Main menu</DialogDescription>
        <nav aria-label="Workspace navigation (mobile)">
          <NavList
            orgSlug={orgSlug}
            canManageKeys={canManageKeys}
            isPlatformAdmin={isPlatformAdmin}
            idPrefix="m-"
          />
        </nav>
      </DialogContent>
    </Dialog>
  );
}

export function SidebarNav({
  orgSlug,
  compact = false,
  canManageKeys = true,
  isPlatformAdmin = false,
}: {
  orgSlug: string;
  /** Mobile variant: a menu button that opens a full drawer (below md). */
  compact?: boolean;
  /** Members don't see the AI accounts entry; they can't open that page. */
  canManageKeys?: boolean;
  /** ADMIN_EMAILS members get the Platform group (/admin/*). */
  isPlatformAdmin?: boolean;
}) {
  if (compact) {
    return (
      <MobileDrawer
        orgSlug={orgSlug}
        canManageKeys={canManageKeys}
        isPlatformAdmin={isPlatformAdmin}
      />
    );
  }
  return (
    <nav aria-label="Workspace navigation" className="px-3 py-4">
      <NavList
        orgSlug={orgSlug}
        canManageKeys={canManageKeys}
        isPlatformAdmin={isPlatformAdmin}
        idPrefix=""
      />
    </nav>
  );
}
