"use client";

import * as React from "react";
import { ChartFrame, RankedBars, type RankedDatum } from "@/shared/components";
import { runsToRankedModelData } from "@/shared/lib/demo-data"; // pure shape adapter — never injects demo data

/**
 * Per-model mention rate across the provided visibility runs.
 *
 * Consumes the run shape from getModelChartRuns / the monitor panel:
 *   runs: { models?: [{model, mention}], timestamp? }[]   OR [] (strict empty).
 *
 * - Bars: mention rate 0-100 per model, aggregated over ALL provided runs
 *   (via runsToRankedModelData), value-desc ordered, labeled as a percentage.
 * - Headline: overall mention rate across every model response in those runs.
 * - Default title states the real window ("last N runs"); callers may override.
 *
 * Used in: /models page and the monitor panel.
 */
export function ModelVisibilityChart({
  runs,
  title,
  className,
}: {
  /** Runs from getModelChartRuns (aeoVisibilityRuns + responses) or []. Strict empty on zero length. */
  runs?:
    | Array<{
        models?: Array<{
          model: string;
          mention: boolean;
          latencyMs?: number;
          [k: string]: unknown;
        }>;
        timestamp?: string;
        [k: string]: unknown;
      }>
    | [];
  title?: string;
  className?: string;
}) {
  const safeRuns = runs && Array.isArray(runs) ? runs : [];
  const ranked = React.useMemo(() => runsToRankedModelData(safeRuns), [safeRuns]);

  // Overall mention rate across every model response in the provided runs —
  // matches exactly what the bars below aggregate (same data, same window).
  const totals = ranked.reduce(
    (acc, r) => {
      acc.mentions += r.mentionCount;
      acc.responses += r.runCount;
      return acc;
    },
    { mentions: 0, responses: 0 },
  );
  const overallRate =
    totals.responses > 0 ? Math.round((totals.mentions / totals.responses) * 100) : null;

  const runCount = safeRuns.length;
  const resolvedTitle =
    title ?? `Model mention rate — last ${runCount || 0} run${runCount === 1 ? "" : "s"}`;

  const isEmpty = ranked.length === 0;

  return (
    <ChartFrame
      title={resolvedTitle}
      value={overallRate !== null ? `${overallRate}%` : "—"}
      size="md"
      className={className}
      empty={
        isEmpty
          ? {
              message: "Run a query in Monitor to see which AI models mention your brand.",
            }
          : false
      }
    >
      {ranked.length > 0 ? (
        <RankedBars
          data={ranked as RankedDatum[]}
          valueLabel="Mention rate"
          valueFormatter={(v) => `${Math.round(v)}%`}
        />
      ) : null}
    </ChartFrame>
  );
}

/**
 * Helper to compute simple visibility series for TrendLine from run history.
 * Aggregates % mentioned per timestamp bucket (for multi-run trend).
 * Real data: pass stored runs ordered oldest→newest or reverse as needed.
 */
export function runsToVisibilityTrend(
  runs: Array<{ timestamp: string; visibility: number }>,
): Array<{ date: string; visibility: number }> {
  return runs
    .slice()
    .reverse() // oldest first for trend
    .map((r) => ({
      date: r.timestamp.slice(0, 10),
      visibility: r.visibility,
    }));
}
