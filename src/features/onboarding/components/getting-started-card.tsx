"use client";

import { Check, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import type { GettingStartedStep } from "@/features/onboarding/components/getting-started";
import { Button } from "@/shared/components/ui/button";

export function GettingStartedCard({
  orgId,
  steps,
  title = "Getting started",
  demo,
}: {
  orgId: string;
  steps: GettingStartedStep[];
  title?: string;
  /** Optional "see the live demo" callout — the answer to a blank first day. */
  demo?: { href: string; label: string; description: string };
}) {
  const storageKey = `gs-dismissed-${orgId}`;
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (window.localStorage.getItem(storageKey) === "1") setDismissed(true);
  }, [storageKey]);

  if (dismissed) return null;

  const done = steps.filter((s) => s.done).length;

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-card p-4 text-card-foreground">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">
            {done} of {steps.length} complete
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          aria-label="Dismiss getting started"
          onClick={() => {
            window.localStorage.setItem(storageKey, "1");
            setDismissed(true);
          }}
        >
          <X className="size-4" />
        </Button>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${(done / steps.length) * 100}%` }}
        />
      </div>

      <ul className="flex flex-col gap-0.5">
        {steps.map((step) =>
          step.done ? (
            <li
              key={step.key}
              className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground"
            >
              <span className="flex size-4 items-center justify-center rounded-full bg-primary text-primary-foreground">
                <Check className="size-3" strokeWidth={2.5} />
              </span>
              <span className="line-through">{step.label}</span>
            </li>
          ) : (
            <li key={step.key}>
              <Link
                href={step.href}
                className="flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted/60"
              >
                <span className="size-4 shrink-0 rounded-full border" />
                {step.label}
              </Link>
            </li>
          ),
        )}
      </ul>

      {demo ? (
        <Link
          href={demo.href}
          className="group flex items-center gap-2.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 transition-colors hover:bg-amber-500/20"
          data-testid="getting-started-demo-link"
        >
          <Sparkles className="size-4 shrink-0 text-amber-600 dark:text-amber-500" />
          <span className="min-w-0">
            <span className="block text-sm font-medium text-amber-700 dark:text-amber-400">
              {demo.label}
            </span>
            <span className="block text-xs text-muted-foreground">{demo.description}</span>
          </span>
          <span className="ml-auto text-amber-600 transition-transform group-hover:translate-x-0.5 dark:text-amber-500">
            →
          </span>
        </Link>
      ) : null}
    </div>
  );
}
