"use client";

import { Line, LineChart, ResponsiveContainer } from "recharts";
import { cn } from "@/shared/lib/utils";
import { entityColor } from "./entity-colors";

export type SparklinePoint = number | { value: number };

/**
 * Axis-free micro trend, 32-40px tall (§5), for KPI context (§6.4): no axes,
 * grid, tooltip, or animation — the adjacent KPI number carries the reading,
 * the sparkline is shape only.
 *
 * AEO: use for visibility % spark in KPI for a query or overall model swarm visibility.
 */
export function Sparkline({
  data,
  height = 36,
  color,
  entityId,
  className,
}: {
  data?: SparklinePoint[] | null;
  /** Clamped to the 32-40px band (§5). */
  height?: number;
  /** Defaults to `--chart-1` (single non-entity series, §5). */
  color?: string;
  /** Entity sparklines carry the entity's identity color (§5). */
  entityId?: string;
  className?: string;
}) {
  const safe = Array.isArray(data) ? data : [];
  const points = safe.map((point, index) => ({
    index,
    value: typeof point === "number" ? point : (point?.value ?? 0),
  }));
  const stroke = entityId ? entityColor(entityId, color) : (color ?? "var(--chart-1)");
  const clamped = Math.min(40, Math.max(32, height));

  // Graceful empty: preserve micro-height slot without recharts [] edge; callers (KpiCard etc) and ChartFrame
  // usually gate, but direct []/null/undefined must never crash or throw in map.
  if (points.length === 0) {
    return (
      <div
        className={cn("w-full bg-transparent", className)}
        style={{ height: clamped }}
        aria-hidden="true"
      />
    );
  }

  return (
    <div className={cn("w-full", className)} style={{ height: clamped }} aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
          <Line
            dataKey="value"
            type="monotone"
            stroke={stroke}
            strokeWidth={2}
            dot={false}
            isAnimationActive={false}
            connectNulls={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
