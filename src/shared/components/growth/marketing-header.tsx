"use client";

import { Menu, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { HeaderAuthButton } from "@/shared/components/app-shell/header-auth-button";
import { ModeToggle } from "@/shared/components/theme/mode-toggle";
import { Button } from "@/shared/components/ui/button";
import { LIVE_PREVIEW_HREF, LIVE_PREVIEW_LABEL } from "@/lib/config/links";
import { cn } from "@/shared/lib/utils";
import { Wordmark } from "./logo";

/** Header nav: full-page links only, never #anchors (DESIGN-SYSTEM.md §5.2). */
export const MARKETING_NAV = [
  { href: "/managed", label: "Managed" },
  { href: "/docs", label: "How it works" },
  { href: "/blog", label: "Blog" },
] as const;

export function MarketingHeader() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: close the menu on every route change
  useEffect(() => setOpen(false), [pathname]);

  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center gap-4 px-5 sm:px-8">
        <Wordmark />
        <nav className="ml-6 hidden items-center gap-1 md:flex" aria-label="Main">
          {MARKETING_NAV.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              aria-current={pathname.startsWith(l.href) ? "page" : undefined}
              className="rounded-full px-3.5 py-2 text-sm font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-coral-soft aria-[current=page]:text-foreground"
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-1.5">
          <ModeToggle />
          <div className="hidden sm:block">
            <HeaderAuthButton />
          </div>
          <Button asChild size="sm" className="hidden rounded-full px-4 md:inline-flex">
            <Link href={LIVE_PREVIEW_HREF}>{LIVE_PREVIEW_LABEL}</Link>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            aria-controls="marketing-menu"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
          </Button>
        </div>
      </div>
      <div
        id="marketing-menu"
        hidden={!open}
        className={cn("border-t bg-background px-5 pb-6 pt-3 md:hidden")}
      >
        <nav aria-label="Main mobile" className="flex flex-col">
          {MARKETING_NAV.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className="rounded-xl px-3 py-3 text-base font-semibold hover:bg-muted"
            >
              {l.label}
            </Link>
          ))}
          <Link
            href="/auth/sign-in"
            className="rounded-xl px-3 py-3 text-base font-semibold hover:bg-muted"
          >
            Sign in
          </Link>
        </nav>
        <Button asChild className="mt-3 h-11 w-full rounded-full">
          <Link href={LIVE_PREVIEW_HREF}>{LIVE_PREVIEW_LABEL}</Link>
        </Button>
      </div>
    </header>
  );
}
