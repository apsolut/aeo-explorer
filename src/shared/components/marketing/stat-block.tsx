import type * as React from "react";

import { cn } from "@/shared/lib/utils";

export interface StatItem {
  /** Display value — kept as a string so "3×2", "~15 min", "0" all work. */
  value: string;
  label: string;
  description?: string;
}

/**
 * Row of big counters: hairline top rule per stat, tabular-nums display
 * values, muted descriptors. The number is the headline; everything else
 * stays quiet.
 */
export function StatBlock({
  stats,
  className,
  ...props
}: React.ComponentProps<"dl"> & {
  stats: StatItem[];
}) {
  return (
    <dl className={cn("grid gap-x-8 gap-y-10 sm:grid-cols-3", className)} {...props}>
      {stats.map((stat) => (
        <div key={stat.label} className="flex flex-col border-t pt-6">
          <dt className="order-2 mt-4 text-sm font-medium">{stat.label}</dt>
          <dd className="order-1 text-5xl font-semibold tracking-tight tabular-nums sm:text-6xl">
            {stat.value}
          </dd>
          {stat.description ? (
            <dd className="order-3 mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {stat.description}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}
