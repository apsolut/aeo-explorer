"use client";

import { ReferenceLine } from "recharts";

/**
 * Model/prompt-version change marker for tracking time series — a BINDING
 * honesty rule (§6.3): version changes must be visible on the chart. Renders
 * a muted vertical dashed hairline with a small label; never a data color.
 *
 * AEO: ideal for marking LLM model rollout or prompt template change on visibility trends.
 *
 * Render inside any kit chart's annotation layer (as a child of TrendLine,
 * ComparisonBars, or StackedSeries).
 */
export function VersionAnnotation({
  x,
  label,
}: {
  /** X value in data space (e.g. the bucket date of the change). */
  x: string | number;
  /** Small muted label, e.g. "v3 prompt". */
  label?: string;
}) {
  return (
    <ReferenceLine
      x={x}
      stroke="var(--muted-foreground)"
      strokeWidth={1}
      strokeOpacity={0.5}
      strokeDasharray="4 4"
      label={
        label
          ? {
              value: label,
              position: "insideTopLeft",
              fontSize: 13,
              fill: "var(--muted-foreground)",
            }
          : undefined
      }
    />
  );
}
