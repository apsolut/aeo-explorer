import type * as React from "react";

import { cn } from "@/shared/lib/utils";

function Dots({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn("flex shrink-0 items-center gap-1.5", className)}>
      <span className="size-2.5 rounded-full border bg-muted" />
      <span className="size-2.5 rounded-full border bg-muted" />
      <span className="size-2.5 rounded-full border bg-muted" />
    </span>
  );
}

/**
 * Fake browser chrome (three dots + url pill) around LIVE components.
 * Contract: children are real, rendered UI with sample data — never images
 * or screenshots (design-system §7, Marketing group).
 */
export function BrowserFrame({
  url = "app.apsolut-starter.dev",
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  /** Address shown in the url pill. */
  url?: string;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden rounded-xl border bg-card text-card-foreground shadow-md",
        className,
      )}
      {...props}
    >
      <div className="flex items-center justify-between gap-4 border-b bg-muted/40 px-4 py-2.5">
        <Dots />
        <span className="flex h-6 max-w-xs min-w-0 flex-1 items-center justify-center rounded-md border bg-background px-3">
          <span className="break-words font-mono text-xs text-muted-foreground">{url}</span>
        </span>
        {/* invisible mirror keeps the url pill optically centered */}
        <Dots className="invisible" />
      </div>
      <div className="bg-background">{children}</div>
    </div>
  );
}
