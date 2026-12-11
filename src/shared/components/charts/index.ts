/**
 * Chart kit (design-system §5-§6): the ONLY chart surface in the app.
 * Features import from this barrel; importing recharts outside
 * `shared/components/charts/` is a boundary violation (CI-enforced).
 *
 * Pattern map (§6.8): share composition over time -> StackedSeries normalized
 * area; daily volume by entity -> StackedSeries absolute bars; ranked
 * snapshot -> RankedBars + DeltaBadge; entity trend comparison -> TrendLine
 * multi-series; period comparison -> ComparisonBars; KPI context -> Sparkline.
 *
 * AEO extensions (§13):
 * - RankedBars fully supports `mentioned?: boolean` on RankedDatum for green (mentionColor true=owned/mentioned)
 *   vs muted (false=missing) bars. Primary for model visibility viz (per-LLM mention from aeoLlmResponses).
 *   Sort + tooltip prioritize AEO owned vs missing. Flexible id/entityId.
 * - Use `entityColor(id)` + `mentionColor(mentioned)` (both exported).
 * - StackedSeries (normalized for share-of-voice from citations) + TrendLine handle zero/empty data + normalized
 *   mode cleanly when wrapped in ChartFrame (use its `empty` prop for no-data states).
 * - runsToRankedModelData (in demo-data) transforms run model arrays 1:1 to RankedDatum for perfect AEO wiring.
 * - JSDoc + docs reference AEO use cases: model visibility, owned vs missing, citations share, runs.
 * - Compatible query return shapes (from features/aeo/queries.ts): VisibilityShareRow, RankedMention,
 *   AeoDashboardData etc. fall back to DEMO_SHARE/DEMO_RANKED/DEMO_RUNS (see demo-data.ts §15 docs).
 * Data from visibility runs / aeo tables map directly (no direct recharts outside this barrel).
 */
export { VersionAnnotation } from "./annotations";
export { ChartFrame, DeltaBadge } from "./chart-frame";
export {
  type ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartStyle,
  ChartTooltip,
  ChartTooltipContent,
} from "./chart-primitives";
export { ComparisonBars, type ComparisonDatum } from "./comparison-bars";
export {
  CAT_COUNT,
  catIndex,
  chipStyle,
  chipStyleForColor,
  entityColor,
  fnv1a,
  mentionColor,
} from "./entity-colors";
export {
  formatCompact,
  formatDateShort,
  formatDateTick,
  formatDelta,
  formatPercent,
} from "./formatters";
export { RankedBars, type RankedDatum } from "./ranked-bars";
export { Sparkline, type SparklinePoint } from "./sparkline";
export { StackedSeries } from "./stacked-series";
export {
  averageByEntity,
  computeStackOrder,
  MAX_VISIBLE_ENTITIES,
  OTHER_KEY,
  type PreparedStack,
  prepareStack,
  type StackEntity,
  type StackedDatum,
} from "./stacked-series-logic";
export { TrendLine, type TrendSeries } from "./trend-line";
