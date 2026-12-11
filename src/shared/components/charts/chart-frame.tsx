import { AlertCircleIcon } from "lucide-react";
import Link from "next/link";
import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";

const HEIGHTS = { sm: 200, md: 240, lg: 320 } as const;

export function DeltaBadge({
  text,
  direction,
}: {
  text: string;
  direction: "up" | "down" | "flat";
}) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums",
        direction === "up" && "bg-good-soft text-good",
        // Down = amber "bad", never red or coral (DESIGN-SYSTEM.md §2.3).
        direction === "down" && "bg-bad-soft text-bad",
        direction === "flat" && "bg-muted text-muted-foreground",
      )}
    >
      {text}
    </span>
  );
}

/**
 * Chart kit frame (design-system §5/§6): number first, chart second.
 * Header carries the headline value + delta; the chart below is evidence.
 *
 * Empty states describe what's missing in product language and, when there is a
 * next step, carry a real link action — never a route path inside the copy.
 */
export function ChartFrame({
  title,
  value,
  delta,
  size = "md",
  loading = false,
  empty,
  children,
  className,
}: {
  title: string;
  value?: string;
  delta?: { text: string; direction: "up" | "down" | "flat" };
  size?: keyof typeof HEIGHTS;
  loading?: boolean;
  /** Empty state must name the action (§6.6); `action` renders a real link. */
  empty?: { message: string; action?: { label: string; href: string } } | false;
  children: React.ReactNode;
  className?: string;
}) {
  const height = HEIGHTS[size];
  const frameLabel = title;
  return (
    <section
      aria-label={frameLabel}
      data-testid="chart-frame"
      data-chart-title={title.toLowerCase().replace(/\s+/g, "-")}
      className={cn("rounded-lg border bg-card p-4 text-card-foreground", className)}
    >
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm text-muted-foreground">{title}</p>
        {delta ? <DeltaBadge {...delta} /> : null}
      </div>
      {value ? <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p> : null}
      <div className="mt-3" style={{ height }} aria-live="polite">
        {loading ? (
          <Skeleton className="size-full" aria-hidden="true" />
        ) : empty ? (
          <div
            role="status"
            aria-live="polite"
            className="flex size-full flex-col items-center justify-center gap-1 rounded-md border border-dashed bg-muted/30 px-3 py-2 text-center"
          >
            <div className="mb-0.5 flex size-6 items-center justify-center rounded bg-muted text-muted-foreground">
              <AlertCircleIcon className="size-3.5" />
            </div>
            <p className="px-2 text-center text-xs text-muted-foreground leading-snug">
              {empty.message}
            </p>
            {empty.action ? (
              <Link
                href={empty.action.href}
                className="mt-1 text-xs font-medium text-primary hover:underline"
              >
                {empty.action.label}
              </Link>
            ) : null}
          </div>
        ) : (
          children
        )}
      </div>
    </section>
  );
}
