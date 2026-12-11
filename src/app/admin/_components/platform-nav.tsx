"use client";

import { ArrowLeft, Menu } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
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
import { PLATFORM_TABS, parsePlatformTab } from "../_lib/tabs";

const itemClass = (active: boolean) =>
  cn(
    "flex min-h-10 items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors focus-ring",
    active
      ? "bg-sidebar-accent font-bold text-sidebar-accent-foreground"
      : "font-medium text-sidebar-foreground/80 hover:bg-muted hover:text-sidebar-foreground",
  );

function PlatformNavList() {
  const pathname = usePathname();
  const tab = parsePlatformTab(useSearchParams().get("tab"));
  const onPlatform = pathname === "/admin";
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="px-3 pb-1 text-xs font-bold text-muted-foreground">Platform</p>
        {PLATFORM_TABS.map((item) => {
          const active = onPlatform && tab === item.id;
          return (
            <Link
              key={item.id}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={itemClass(active)}
            >
              <item.icon
                aria-hidden="true"
                className={cn(
                  "size-[18px] shrink-0",
                  active ? "text-primary" : "text-muted-foreground",
                )}
                strokeWidth={2}
              />
              <span className="min-w-0 flex-1">{item.label}</span>
            </Link>
          );
        })}
      </div>
      <div className="flex flex-col gap-1">
        <p className="px-3 pb-1 text-xs font-bold text-muted-foreground">Workspace</p>
        <Link href="/app" className={itemClass(false)}>
          <ArrowLeft aria-hidden="true" className="size-[18px] shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">Back to workspace</span>
        </Link>
      </div>
    </div>
  );
}

export function PlatformSidebarNav() {
  return (
    <nav aria-label="Platform navigation" className="px-3 py-4">
      <PlatformNavList />
    </nav>
  );
}

export function PlatformMobileDrawer() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const search = useSearchParams().toString();
  // biome-ignore lint/correctness/useExhaustiveDependencies: close after navigating
  useEffect(() => setOpen(false), [pathname, search]);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open menu">
          <Menu aria-hidden="true" />
        </Button>
      </DialogTrigger>
      <DialogContent className="top-0 left-0 grid h-dvh max-h-dvh w-[86vw] max-w-[20rem] translate-x-0 translate-y-0 content-start gap-5 overflow-y-auto rounded-none rounded-r-[24px] bg-sidebar p-4 pt-5 sm:max-w-[20rem] data-open:zoom-in-100 data-open:slide-in-from-left-8">
        <div className="flex items-center gap-2 px-2">
          <LogoMark />
          <DialogTitle className="text-base font-extrabold">AEO Explorer</DialogTitle>
        </div>
        <DialogDescription className="sr-only">Platform menu</DialogDescription>
        <nav aria-label="Platform navigation (mobile)">
          <PlatformNavList />
        </nav>
      </DialogContent>
    </Dialog>
  );
}
