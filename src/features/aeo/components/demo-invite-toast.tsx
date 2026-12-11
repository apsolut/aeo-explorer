"use client";

import { Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";

const DISMISS_KEY = "aeo:demo-invite-dismissed";

/**
 * Bottom-right invitation into the live showcase for brand-new workspaces.
 *
 * Not a sonner toast on purpose: those auto-expire, and the one moment this
 * matters is a user staring at an empty dashboard deciding whether to leave.
 * X closes it for the session; the checkbox retires it permanently
 * (localStorage — a preference, not account state).
 */
export function DemoInviteToast({ href }: { href: string }) {
  const [visible, setVisible] = useState(false);
  const [dontShowAgain, setDontShowAgain] = useState(false);

  // Mount-gated so SSR/hydration never flashes it for opted-out users.
  useEffect(() => {
    try {
      if (window.localStorage.getItem(DISMISS_KEY) !== "1") setVisible(true);
    } catch {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  function close() {
    if (dontShowAgain) {
      try {
        window.localStorage.setItem(DISMISS_KEY, "1");
      } catch {
        // Storage unavailable: session-only dismissal is fine.
      }
    }
    setVisible(false);
  }

  return (
    <div
      className="fixed right-4 bottom-4 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-lg border bg-card p-4 shadow-lg"
      role="dialog"
      aria-label="Live demo invitation"
      data-testid="demo-invite-toast"
    >
      <div className="flex items-start gap-2.5">
        <Sparkles className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-500" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">See the platform fully populated</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            The live demo tracks 12 AI coding tools with daily scans — every report, chart and
            citation filled with real data. Read-only.
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="-mt-1 -mr-1 size-6 shrink-0 text-muted-foreground"
          aria-label="Close"
          onClick={close}
        >
          <X className="size-3.5" />
        </Button>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        <label className="flex cursor-pointer items-center gap-1.5 text-xs text-muted-foreground">
          <Checkbox
            checked={dontShowAgain}
            onCheckedChange={(v) => setDontShowAgain(v === true)}
            className="size-3.5"
            aria-label="Don't show this again"
          />
          Don&rsquo;t show again
        </label>
        <Button
          asChild
          size="sm"
          className="bg-amber-600 font-semibold text-white hover:bg-amber-700"
        >
          <Link href={href} onClick={close} data-testid="demo-invite-open">
            Open live demo
          </Link>
        </Button>
      </div>
    </div>
  );
}
