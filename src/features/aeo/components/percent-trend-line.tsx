"use client";

import { TrendLine, type TrendSeries } from "@/shared/components";

/**
 * TrendLine with a percent y-axis. Exists because valueFormatter is a function
 * and can't be passed across the RSC boundary from server pages (e.g.
 * /monitor/[queryId]); the formatter lives client-side here instead.
 */
export function PercentTrendLine({
  data,
  series,
}: {
  data?: Array<Record<string, string | number | null | undefined>> | null;
  series: TrendSeries | TrendSeries[];
}) {
  return <TrendLine data={data} series={series} valueFormatter={(v) => `${Math.round(v)}%`} />;
}
