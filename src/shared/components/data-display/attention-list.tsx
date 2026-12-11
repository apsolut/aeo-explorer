import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import type * as React from "react";
import { cn } from "@/shared/lib/utils";

export type AttentionSeverity = "info" | "warning" | "critical";

export interface AttentionItem {
  severity: AttentionSeverity;
  title: string;
  description?: string;
  href: string;
  /** Action label for the link, e.g. "Review sources". */
  action: string;
}

const SEVERITY_DOT: Record<AttentionSeverity, string> = {
  // Ring token = accent (links/selection/focus/info per design-system §3).
  info: "bg-ring",
  warning: "bg-warning",
  critical: "bg-destructive",
};

/**
 * "Needs attention" list (design-system §7 Data display): severity dot,
 * title/description, action link. Quiet all-clear state when empty.
 */
export function AttentionList({
  items,
  emptyMessage = "Nothing needs attention right now.",
  className,
  ...props
}: React.ComponentProps<"div"> & {
  items: AttentionItem[];
  emptyMessage?: string;
}) {
  const safeItems = Array.isArray(items) ? items : [];
  return (
    <div
      data-slot="attention-list"
      data-testid="attention-list"
      className={cn("overflow-hidden rounded-lg border bg-card text-card-foreground", className)}
      {...props}
    >
      {safeItems.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-muted-foreground">{emptyMessage}</p>
      ) : (
        <ul className="divide-y" aria-label="Needs attention items">
          {safeItems.map((item) => (
            <li key={item.href + item.title} className="flex items-start gap-3 p-3.5">
              <span
                aria-hidden="true"
                className={cn("mt-1.5 size-2 shrink-0 rounded-full", SEVERITY_DOT[item.severity])}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{item.title}</p>
                {item.description ? (
                  <p className="mt-0.5 text-sm text-muted-foreground">{item.description}</p>
                ) : null}
              </div>
              <Link
                href={item.href}
                className="inline-flex shrink-0 items-center gap-0.5 rounded-md text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                {item.action}
                <ChevronRightIcon className="size-3.5 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
