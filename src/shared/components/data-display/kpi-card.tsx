import type * as React from "react";
import { DeltaBadge } from "@/shared/components";
import { cn } from "@/shared/lib/utils";

/**
 * KPI card (design-system §7 Data display): number first — label, headline
 * value in tabular figures, optional delta, optional sparkline slot (pass the
 * chart kit's Sparkline; this card only reserves the space).
 */
export function KpiCard({
  label,
  value,
  delta,
  sparkline,
  hint,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  label: string;
  value: string;
  /** One plain-language line under the number: what it means (DESIGN-SYSTEM.md §6.7). */
  hint?: string;
  delta?: { text: string; direction: "up" | "down" | "flat" };
  sparkline?: React.ReactNode;
}) {
  return (
    <div
      data-slot="kpi-card"
      data-testid="kpi-card"
      className={cn(
        "flex flex-col rounded-[18px] border bg-card p-5 text-card-foreground shadow-sm",
        className,
      )}
      {...props}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="min-w-0 text-sm font-semibold text-muted-foreground">{label}</p>
        {delta ? <DeltaBadge {...delta} /> : null}
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <p className="text-[40px] font-extrabold leading-[44px] tracking-[-0.03em] tabular-nums">
          {value}
        </p>
        {sparkline ? (
          <div className="h-10 w-28 shrink-0 text-coral" aria-hidden="true">
            {sparkline}
          </div>
        ) : null}
      </div>
      {hint ? <p className="mt-3 text-xs leading-relaxed text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
