"use client";

import Link from "next/link";
import type { ModelSummaryItem } from "@/features/aeo/lib/types";
import { EmptyState } from "@/shared/components";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";

/**
 * Per-model mention-rate tiles from getModelsSummary.
 * The summary aggregates every stored response for the org (all time), so each
 * tile states that window explicitly. Empty stats → EmptyState with a Monitor link.
 */
export function ModelsStatusSummary({
  orgSlug,
  modelStats,
  canRun,
}: {
  orgSlug: string;
  /** aeo:run (owner/admin). Read-only members get no "go run something" button. */
  canRun: boolean;
  /** From getModelsSummary: {model, visibility: mention-rate %, count?}[] — all-time aggregate. */
  modelStats?: ModelSummaryItem[];
}) {
  const stats = Array.isArray(modelStats) ? modelStats : [];

  if (stats.length === 0) {
    return (
      <EmptyState
        title={canRun ? "Add your first query" : "No model results yet"}
        description={
          canRun
            ? "Model-by-model visibility appears here after you run your queries in Monitor."
            : "Model-by-model visibility appears here once this workspace has run checks."
        }
        action={
          canRun ? (
            <Button asChild size="sm">
              <Link href={`/app/${orgSlug}/monitor`}>Go to Monitor</Link>
            </Button>
          ) : undefined
        }
      />
    );
  }

  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-5">
        {stats.map((s) => {
          const v = s.visibility;
          const isHigh = v >= 75;
          const isMed = v >= 55 && v < 75;
          const label = s.model.length > 18 ? `${s.model.slice(0, 15)}…` : s.model;
          const responses =
            typeof s.count === "number" && s.count > 0
              ? `${s.count} response${s.count === 1 ? "" : "s"} · all time`
              : "all time";
          return (
            <div
              key={s.model}
              className="flex flex-col rounded-md border bg-background/50 p-2.5 transition-colors hover:bg-background/70"
            >
              <span className="text-sm font-medium tracking-tight break-words" title={s.model}>
                {label}
              </span>
              <div
                className={cn(
                  "mt-1 text-2xl font-semibold tabular-nums",
                  isHigh && "text-good ",
                  isMed && "text-amber-600 dark:text-amber-400",
                  !isHigh && !isMed && "text-bad ",
                )}
              >
                {v}
                <span className="ml-px text-xs font-normal text-muted-foreground">%</span>
              </div>
              <div className="text-xs text-muted-foreground">{responses}</div>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Share of answers that mention your brand, per model — all time.
      </p>
    </div>
  );
}
