import type * as React from "react";
import { RelativeTime } from "@/shared/components/data-display/relative-time";
import { cn } from "@/shared/lib/utils";

export interface ActivityItem {
  who: string;
  what: string;
  when: Date;
  icon?: React.ReactNode;
}

/**
 * Timeline of "who did what, when" (design-system §7 Data display).
 * Timestamps are hydration-safe via RelativeTime.
 */
export function ActivityFeed({
  items,
  emptyMessage = "Visibility checks appear here after they run.",
  className,
  ...props
}: React.ComponentProps<"div"> & {
  items: ActivityItem[];
  emptyMessage?: string;
}) {
  const safeItems = Array.isArray(items) ? items : [];
  if (safeItems.length === 0) {
    return (
      <div
        data-slot="activity-feed"
        data-testid="activity-feed"
        className={cn("rounded-lg border border-dashed px-4 py-8 text-center", className)}
        {...props}
      >
        <p className="text-sm text-muted-foreground">{emptyMessage}</p>
      </div>
    );
  }
  return (
    <div data-slot="activity-feed" data-testid="activity-feed" className={className} {...props}>
      <ol>
        {safeItems.map((item, index) => {
          const whenDate =
            item?.when instanceof Date ? item.when : new Date(item?.when || Date.now());
          const whenMs = whenDate.getTime ? whenDate.getTime() : Date.now();
          const who = typeof item?.who === "string" ? item.who : "system";
          const what = typeof item?.what === "string" ? item.what : "";
          return (
            <li key={`${whenMs}-${who}-${what}`} className="relative flex gap-3 pb-6 last:pb-0">
              {index < safeItems.length - 1 ? (
                <span
                  aria-hidden="true"
                  className="absolute top-8 bottom-0 left-3.5 w-px bg-border"
                />
              ) : null}
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full border bg-card text-xs font-medium text-muted-foreground [&_svg:not([class*='size-'])]:size-3.5">
                {item?.icon ?? (typeof who === "string" ? who.charAt(0).toUpperCase() : "?")}
              </span>
              <div className="min-w-0 pt-1">
                <p className="text-sm leading-snug">
                  <span className="font-medium">{who}</span>{" "}
                  <span className="text-muted-foreground">{what}</span>
                </p>
                <RelativeTime date={whenDate} className="text-xs text-muted-foreground" />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
