"use client";

import { Bar, BarChart, Cell, LabelList, XAxis, YAxis } from "recharts";
import { cn } from "@/shared/lib/utils";
import {
  type ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "./chart-primitives";
import { entityColor, mentionColor } from "./entity-colors";
import { formatCompact } from "./formatters";

export type RankedDatum = {
  /** Entity id — drives the stable identity color (§5). For AEO model data, use the model slug e.g. "gpt-4o".
   * Also accepts `entityId` for compat with brand mention adapters (getBrandMentions etc). */
  id?: string;
  /** Alternative id field (from RankedMention / DEMO shapes) for entity color resolution when `mentioned` absent. */
  entityId?: string;
  label: string;
  value: number;
  /** Explicit stored entity color override. */
  color?: string;
  /**
   * AEO model visibility: when present (from visibility run / aeoLlmResponses.mention / RunResult.models),
   * color the bar using mentionColor (green var(--success) for true=owned/mentioned in LLM answer;
   * muted-foreground for false=missing). Overrides entity color.
   * Perfect for owned vs missing per-model snapshots in visibility charts and ModelVisibilityChart.
   * Real data: map from aeoLlmResponses or DEMO_MODEL_RESULTS via runsToRankedModelData.
   * Tooltip annotates "✓ mentioned (owned)" vs "– missing".
   */
  mentioned?: boolean;
};

/**
 * Ranked snapshot, horizontal (§6.4): sorted descending, entity identity
 * colors (§5), compact value labels at the bar end. Zero-baselined always;
 * no grid — the value labels carry the reading.
 *
 * AEO excellence (model visibility, owned vs missing):
 * - `mentioned?: boolean` on datum fully supported: uses mentionColor(true) → var(--success) green
 *   for owned/mentioned visibility; mentionColor(false) → var(--muted-foreground) for missing.
 *   When `mentioned` present, it takes precedence over entityColor for fill + cells.
 * - Sort prioritizes mentioned=true (owned) first when flag present (for AEO model lists);
 *   falls back to value-desc for regular entity ranked data.
 * - Tooltip enhanced for AEO: shows "✓ mentioned (owned)" / "– missing" when mentioned bool in payload.
 * - id/entityId flexible for models (id="gpt-4o") or brands from citations.
 * - Zero values honest (baseline); when used for models with runsToRankedModelData, uniform positive
 *   height + color distinguishes owned vs missing perfectly inside ChartFrame.
 * - Docs: see ModelVisibilityChart, visibility page, dashboard AEO sections, entity-colors mentionColor.
 * Works 1:1 with real aeoCitations (getBrandMentions -> RankedMention w/ mentioned for isOwned) + aeoLlmResponses.
 * Segment 5: visibility ranked from fetchVisibilityData/getBrandMentions; ChartFrame.empty + length guard in pages; uses entityColor/mentionColor.
 * (Segment-13 polished — full mentioned + AEO docs + robust adapter.)
 */
export function RankedBars({
  data,
  valueLabel = "Value",
  valueFormatter = formatCompact,
  className,
  children,
}: {
  data?: RankedDatum[] | null;
  /** Tooltip label for the value row. */
  valueLabel?: string;
  valueFormatter?: (value: number) => string;
  className?: string;
  children?: React.ReactNode;
}) {
  const safe = Array.isArray(data) ? data : [];
  // Graceful []/null/0: never spread null; zero values honest in sort (AEO owned first still applied).
  const rows = [...safe]
    .sort((a, b) => {
      const ma = a.mentioned;
      const mb = b.mentioned;
      if (typeof ma === "boolean" && typeof mb === "boolean" && ma !== mb) {
        return ma ? -1 : 1; // AEO: mentioned/owned first
      }
      return (b.value || 0) - (a.value || 0);
    })
    .map((d) => {
      const itemId = d.id ?? (d as { entityId?: string }).entityId ?? d.label;
      return {
        ...d,
        id: itemId,
        fill: d.mentioned !== undefined ? mentionColor(d.mentioned) : entityColor(itemId, d.color),
      };
    });
  const config: ChartConfig = { value: { label: valueLabel } };

  // AEO-aware tooltip: when `mentioned` present on payload, show status in the name area.
  // Formatter returns tuple [formattedValue, augmentedName] per recharts/shadcn convention.
  // Robust to id/entityId and model vs brand data.
  const aeoTooltipContent = (
    <ChartTooltipContent
      formatter={(value, name, item) => {
        const payload =
          item && typeof item === "object" && "payload" in item
            ? (item as { payload?: { mentioned?: boolean; [k: string]: unknown } }).payload
            : undefined;
        if (payload && typeof payload.mentioned === "boolean") {
          const status = payload.mentioned ? "✓ mentioned (owned)" : "– missing";
          const val = typeof value === "number" ? valueFormatter(value) : String(value ?? "");
          const modelOrLabel = payload.label ?? payload.id ?? name ?? "Model";
          return [val, `${modelOrLabel} ${status}`];
        }
        return undefined;
      }}
    />
  );

  // Graceful empty for direct []/null usage (callers + ChartFrame guard preferred, but defend here too).
  if (rows.length === 0) {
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
        data={rows}
        layout="vertical"
        margin={{ top: 0, right: 44, bottom: 0, left: 0 }}
        barCategoryGap="28%"
      >
        <XAxis type="number" hide domain={[0, "dataMax"]} />
        <YAxis
          type="category"
          dataKey="label"
          axisLine={false}
          tickLine={false}
          width="auto"
          tickMargin={6}
          tick={{ fontSize: 13, fill: "var(--muted-foreground)" }}
        />
        <ChartTooltip cursor={{ fill: "var(--muted)" }} content={aeoTooltipContent} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={20} animationDuration={200}>
          {rows.map((row) => (
            <Cell key={`${row.id ?? row.label ?? "r"}-${row.value ?? "v"}`} fill={row.fill} />
          ))}
          <LabelList
            dataKey="value"
            position="right"
            offset={6}
            fill="var(--foreground)"
            fontSize={13}
            fontWeight={500}
            formatter={(value) => valueFormatter(Number(value))}
          />
        </Bar>
        {children}
      </BarChart>
    </ChartContainer>
  );
}
