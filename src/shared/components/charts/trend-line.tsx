"use client";

import { CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts";
import { cn } from "@/shared/lib/utils";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "./chart-primitives";
import { entityColor } from "./entity-colors";
import { formatCompact, formatDateTick } from "./formatters";
import { LegendChips } from "./legend-chips";

export type TrendSeries = {
  /** Data key in each row. */
  key: string;
  label: string;
  /** Entity series resolve stable identity colors (§5); omit for positional `--chart-n`. */
  entityId?: string;
  /** Explicit stored color override (e.g. an entity's saved color). */
  color?: string;
  /** Previous-period series: ALWAYS muted-foreground + dashed (§5), never a palette color. */
  previous?: boolean;
};

const PREVIOUS_COLOR = "var(--muted-foreground)";

function resolveSeriesColor(series: TrendSeries, positional: number): string {
  if (series.previous) return PREVIOUS_COLOR;
  if (series.color) return series.color;
  if (series.entityId) return entityColor(series.entityId);
  return `var(--chart-${Math.max(1, Math.min(positional, 5))})`;
}

/**
 * Trend over time (§6.4), single or multi series. Encoded defaults per §5:
 * horizontal-only hairline grid, no axis/tick lines, 11px muted labels, max 5
 * y-ticks, compact formatting, 2px monotone lines with no dots, <=200ms
 * animation, gaps render as gaps. Previous-period series are always muted +
 * dashed. Legend only beyond 2 series (§6.5).
 *
 * AEO: feed aggregated visibility % per date (from runs), or per-model series
 * (key= model, entityId optional). Use VersionAnnotation for model/prompt changes.
 * Handles normalized-style (percent 0-100) + zero data (flat at 0) cleanly when parent
 * ChartFrame supplies empty for no-runs case.
 */
export function TrendLine({
  data,
  series,
  xKey = "date",
  valueFormatter = formatCompact,
  xFormatter = formatDateTick,
  className,
  children,
}: {
  data?: Array<Record<string, string | number | null | undefined>> | null;
  series: TrendSeries | TrendSeries[];
  xKey?: string;
  valueFormatter?: (value: number) => string;
  xFormatter?: (value: string | number) => string;
  className?: string;
  /** Annotation layer, e.g. `<VersionAnnotation />` for model/prompt changes (§6.3). */
  children?: React.ReactNode;
}) {
  const safeData = Array.isArray(data) ? data : [];
  const list = Array.isArray(series) ? series : [series];
  const positionalSeries = list.filter((s) => !s.previous && !s.color && !s.entityId);
  const resolved = list.map((s) => ({
    ...s,
    resolvedColor: resolveSeriesColor(s, positionalSeries.indexOf(s) + 1),
  }));
  const config: ChartConfig = Object.fromEntries(resolved.map((s) => [s.key, { label: s.label }]));
  const showLegend = resolved.length > 2;

  // Graceful [] / null / zero-rows for trend (zero data flat at baseline is valid, but full-empty array is no-data journey).
  if (safeData.length === 0) {
    return (
      <div className={cn("flex h-full w-full flex-col", className)}>
        <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground/60">
          —
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex h-full w-full flex-col", className)}>
      {showLegend ? (
        <LegendChips
          className="mb-2"
          items={resolved.map((s) => ({ key: s.key, label: s.label, color: s.resolvedColor }))}
        />
      ) : null}
      <ChartContainer config={config} className="aspect-auto min-h-0 w-full flex-1 tabular-nums">
        {/* Recharts empty data gracefully handled by guard + ChartFrame.empty in normal use; safeData prevents null crash. */}
        <LineChart data={safeData} margin={{ top: 4, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.5} />
          <XAxis
            dataKey={xKey}
            axisLine={false}
            tickLine={false}
            tickMargin={8}
            minTickGap={24}
            tick={{ fontSize: 13, fill: "var(--muted-foreground)" }}
            tickFormatter={(value) => xFormatter(value)}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tickCount={5}
            width="auto"
            tickMargin={6}
            tick={{ fontSize: 13, fill: "var(--muted-foreground)" }}
            tickFormatter={(value) => valueFormatter(Number(value))}
            domain={[0, "dataMax" as "dataMax"]}
          />
          <ChartTooltip
            cursor={{ stroke: "var(--border)" }}
            content={
              <ChartTooltipContent
                labelFormatter={(label) =>
                  typeof label === "string" || typeof label === "number" ? xFormatter(label) : label
                }
              />
            }
          />
          {resolved.map((s) => (
            <Line
              key={s.key}
              dataKey={s.key}
              type="monotone"
              stroke={s.resolvedColor}
              strokeWidth={2}
              strokeDasharray={s.previous ? "4 4" : undefined}
              dot={false}
              activeDot={{ r: 3 }}
              connectNulls={false}
              animationDuration={200}
            />
          ))}
          {children}
        </LineChart>
      </ChartContainer>
    </div>
  );
}
