"use client";

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { cn } from "@/shared/lib/utils";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "./chart-primitives";
import { formatCompact, formatDateTick } from "./formatters";

export type ComparisonDatum = {
  label: string | number;
  current: number;
  previous: number;
};

/**
 * Period comparison (§6.4): current vs previous, side by side per bucket.
 * Previous period is ALWAYS muted (§5); current carries `--chart-1`. Bars are
 * zero-baselined with radius [4,4,0,0]. No legend — two series explain
 * themselves in the tooltip (§6.5).
 *
 * AEO: compare current vs prev visibility % or mention counts for models/queries.
 */
export function ComparisonBars({
  data,
  currentLabel = "Current",
  previousLabel = "Previous",
  valueFormatter = formatCompact,
  xFormatter,
  xFormat = "date",
  className,
  children,
}: {
  data?: ComparisonDatum[] | null;
  currentLabel?: string;
  previousLabel?: string;
  valueFormatter?: (value: number) => string;
  /** Client-only callers. Server components must use `xFormat` (functions cannot cross the RSC boundary). */
  xFormatter?: (value: string | number) => string;
  /** Serializable tick format: "date" (default) or "label" (show the bucket label as is). */
  xFormat?: "date" | "label";
  className?: string;
  /** Annotation layer, e.g. `<VersionAnnotation />` (§6.3). */
  children?: React.ReactNode;
}) {
  const safe = Array.isArray(data) ? data : [];
  const formatX =
    xFormatter ?? (xFormat === "label" ? (v: string | number) => String(v) : formatDateTick);
  const config: ChartConfig = {
    previous: { label: previousLabel },
    current: { label: currentLabel },
  };

  // Graceful for []/null/0 (period comp never render empty bars; ChartFrame.empty preferred by callers).
  if (safe.length === 0) {
    return (
      <ChartContainer
        config={config}
        className={cn("aspect-auto h-full w-full tabular-nums", className)}
      >
        <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground/60">
          —
        </div>
      </ChartContainer>
    );
  }

  return (
    <ChartContainer
      config={config}
      className={cn("aspect-auto h-full w-full tabular-nums", className)}
    >
      <BarChart
        data={safe}
        margin={{ top: 4, right: 8, bottom: 0, left: 0 }}
        barCategoryGap="24%"
        barGap={2}
      >
        <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.5} />
        <XAxis
          dataKey="label"
          axisLine={false}
          tickLine={false}
          tickMargin={8}
          minTickGap={24}
          tick={{ fontSize: 13, fill: "var(--muted-foreground)" }}
          tickFormatter={(value) => formatX(value)}
        />
        <YAxis
          axisLine={false}
          tickLine={false}
          tickCount={5}
          width="auto"
          tickMargin={6}
          tick={{ fontSize: 13, fill: "var(--muted-foreground)" }}
          tickFormatter={(value) => valueFormatter(Number(value))}
        />
        <ChartTooltip
          cursor={{ fill: "var(--muted)" }}
          content={
            <ChartTooltipContent
              labelFormatter={(label) =>
                typeof label === "string" || typeof label === "number" ? formatX(label) : label
              }
            />
          }
        />
        <Bar
          dataKey="previous"
          fill="var(--muted-foreground)"
          fillOpacity={0.35}
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
          animationDuration={200}
        />
        <Bar
          dataKey="current"
          fill="var(--violet)"
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
          animationDuration={200}
        />
        {children}
      </BarChart>
    </ChartContainer>
  );
}
