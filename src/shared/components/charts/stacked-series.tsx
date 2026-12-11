"use client";

import * as React from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts";
import { cn } from "@/shared/lib/utils";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "./chart-primitives";
import { entityColor } from "./entity-colors";
import { formatCompact, formatDateTick, formatPercent } from "./formatters";
import { LegendChips } from "./legend-chips";
import {
  OTHER_KEY,
  prepareStack,
  type StackEntity,
  type StackedDatum,
} from "./stacked-series-logic";

const OTHER_COLOR = "var(--muted-foreground)";

/**
 * The share-composition hero chart (§5): entities stacked over time as areas
 * or bars, in absolute (volume questions) or normalized-100% (share/
 * composition questions) mode.
 *
 * §6.7 discipline, encoded: stacking order is computed ONCE per view (average
 * value over the range, descending — largest band at the bottom) and never
 * reshuffled per bucket; beyond 8 entities the smallest aggregate into a
 * muted "Other" band stacked on top; legend chips sit top-right, use entity
 * identity colors, and click-toggle series visibility. Honesty rules apply:
 * zero baseline, raw values in the tooltip even in normalized mode.
 *
 * AEO fit: use for share-of-voice across tracked brands over runs/days (from
 * visibility run aggregates). Not typically for per-model (use TrendLine or
 * RankedBars+mentioned instead).
 */
export function StackedSeries({
  data,
  entities,
  mode = "area",
  valueMode = "absolute",
  xKey = "date",
  otherLabel = "Other",
  valueFormatter = formatCompact,
  xFormatter = formatDateTick,
  className,
  primaryEntityId,
  children,
}: {
  /** Buckets: `{ date, [entityId]: number }`. */
  data?: StackedDatum[] | null;
  entities?: StackEntity[] | null;
  mode?: "area" | "bar";
  valueMode?: "absolute" | "normalized";
  xKey?: string;
  otherLabel?: string;
  valueFormatter?: (value: number) => string;
  xFormatter?: (value: string | number) => string;
  className?: string;
  /** AEO: id of your brand (owned citations). Renders "(you)" + thicker stroke so brand stands out vs competitors. */
  primaryEntityId?: string;
  /** Annotation layer, e.g. `<VersionAnnotation />` (§6.3). */
  children?: React.ReactNode;
}) {
  // §6.7: order + Other aggregation computed ONCE per view, not per bucket.
  const safeData = Array.isArray(data) ? data : [];
  const safeEntities = Array.isArray(entities) ? entities : [];
  const prepared = React.useMemo(
    () => prepareStack(safeData, safeEntities),
    [safeData, safeEntities],
  );
  const [hidden, setHidden] = React.useState<ReadonlySet<string>>(new Set());

  const bands = React.useMemo(() => {
    const entityBands = prepared.series.map((entity) => {
      const isPrimary = primaryEntityId && entity.id === primaryEntityId;
      return {
        key: entity.id,
        label: isPrimary ? `${entity.label} (you)` : entity.label,
        // "You" is always coral; competitors use the CVD-safe categorical ramp.
        color: isPrimary ? "var(--coral)" : entityColor(entity.id, entity.color),
        isPrimary,
      };
    });
    return prepared.hasOther
      ? [...entityBands, { key: OTHER_KEY, label: otherLabel, color: OTHER_COLOR }]
      : entityBands;
  }, [prepared, otherLabel, primaryEntityId]);

  const toggle = (key: string) => {
    setHidden((previous) => {
      const next = new Set(previous);
      if (next.has(key)) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  };

  const config: ChartConfig = Object.fromEntries(bands.map((b) => [b.key, { label: b.label }]));
  const isNormalized = valueMode === "normalized";
  const showLegend = bands.length > 2;
  // Stacked bars: only the topmost visible segment gets the [4,4,0,0] radius.
  const topVisibleKey = bands.filter((b) => !hidden.has(b.key)).at(-1)?.key;

  // AEO / zero-data (Segment 5): from real aeoCitations via getVisibilityShare/fetchVisibilityData + chartEntities derive (share keys or tracked).
  // Guard [] + ChartFrame.empty canonical in visibility page/dashboard: never render Stacked with empty data/entities. entityColor used.
  // normalized [0,1]; honesty zero baseline; real [] -> clean empty via caller.
  // Defensive: if reached with [], render placeholder (no recharts crash).
  if (safeData.length === 0 || safeEntities.length === 0) {
    return (
      <div className={cn("flex h-full w-full flex-col", className)}>
        <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground/60">
          —
        </div>
      </div>
    );
  }

  const grid = <CartesianGrid vertical={false} stroke="var(--border)" strokeOpacity={0.5} />;
  const xAxis = (
    <XAxis
      dataKey={xKey}
      axisLine={false}
      tickLine={false}
      tickMargin={8}
      minTickGap={24}
      tick={{ fontSize: 13, fill: "var(--muted-foreground)" }}
      tickFormatter={(value) => xFormatter(value)}
    />
  );
  const yAxis = (
    <YAxis
      axisLine={false}
      tickLine={false}
      tickCount={5}
      width="auto"
      tickMargin={6}
      tick={{ fontSize: 13, fill: "var(--muted-foreground)" }}
      tickFormatter={(value) =>
        isNormalized ? formatPercent(Number(value)) : valueFormatter(Number(value))
      }
      domain={isNormalized ? [0, 1] : [0, "dataMax" as number | "dataMax"]}
    />
  );
  const tooltip = (
    <ChartTooltip
      cursor={mode === "bar" ? { fill: "var(--muted)" } : { stroke: "var(--border)" }}
      content={
        <ChartTooltipContent
          labelFormatter={(label) =>
            typeof label === "string" || typeof label === "number" ? xFormatter(label) : label
          }
        />
      }
    />
  );

  return (
    <div className={cn("flex h-full w-full flex-col", className)}>
      {showLegend ? (
        <LegendChips className="mb-2" items={bands} hidden={hidden} onToggle={toggle} />
      ) : null}
      <ChartContainer config={config} className="aspect-auto min-h-0 w-full flex-1 tabular-nums">
        {mode === "area" ? (
          <AreaChart
            data={prepared.data}
            stackOffset={isNormalized ? "expand" : "none"}
            margin={{ top: 4, right: 8, bottom: 0, left: 0 }}
          >
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            {bands.map((band) => (
              <Area
                key={band.key}
                dataKey={band.key}
                stackId="stack"
                type="monotone"
                stroke={band.color}
                strokeWidth={(band as { isPrimary?: boolean }).isPrimary ? 3 : 2}
                fill={band.color}
                fillOpacity={(band as { isPrimary?: boolean }).isPrimary ? 0.18 : 0.08}
                hide={hidden.has(band.key)}
                dot={false}
                activeDot={{ r: 3 }}
                connectNulls={false}
                animationDuration={200}
              />
            ))}
            {children}
          </AreaChart>
        ) : (
          <BarChart
            data={prepared.data}
            stackOffset={isNormalized ? "expand" : "none"}
            margin={{ top: 4, right: 8, bottom: 0, left: 0 }}
            barCategoryGap="24%"
          >
            {grid}
            {xAxis}
            {yAxis}
            {tooltip}
            {bands.map((band) => (
              <Bar
                key={band.key}
                dataKey={band.key}
                stackId="stack"
                fill={band.color}
                hide={hidden.has(band.key)}
                radius={band.key === topVisibleKey ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                maxBarSize={32}
                animationDuration={200}
              />
            ))}
            {children}
          </BarChart>
        )}
      </ChartContainer>
    </div>
  );
}
