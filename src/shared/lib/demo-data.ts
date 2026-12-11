/**
 * Deterministic demo fixtures (no Math.random) for the /dev/visual gallery
 * and marketing BrowserFrames ONLY. Shapes mirror Tier-2 component props so a
 * buyer can swap each DEMO_* constant for their own query 1:1.
 *
 * STRICT Segment 15 contract (DASHBOARD_PLAN §15 + GOD MODE audit):
 * - DEMO_* are EXCLUSIVELY for: gallery (/dev/visual), marketing frames, and FINAL label/color fallbacks (e.g. DEMO_ENTITIES for id->label map when no real aeoCitations entities).
 * - REAL DATA PATHS (queries.ts, page.tsx, subpages, components): NEVER use DEMO_* values for data.
 *   All get* / fetch* return real aggregates from aeo* tables OR [] / 0 / null on zero rows. Empties / ChartFrame.empty handle.
 * - Queries return shapes (VisibilityShareRow, RankedMention, DashboardKpi, MonitorOverview, ActionRecommendation, ModelSummaryItem, AeoProgress, RecentCitation, TrackedEntity, AeoDashboardData) are 1:1 compatible with component props (KpiCard, RankedBars via RankedDatum, StackedSeries via StackedDatum, WeeklyActionPlanPreview, etc) and mirrored (not populated) by corresponding Demo* .
 * - DEMO_KPIS aligns (after sync) to DashboardKpi + KpiCard (optionals).
 * - DEMO_RANKED / runsToRankedModelData align to RankedMention + RankedDatum (mentioned/isOwned support for AEO).
 * - DEMO_ACTION shape aliases for Weekly preview (component uses plain shape; real ActionRecommendation from queries preferred).
 * - DEMO_ENTITIES used ONLY in labelMap fallbacks + chartEntities last-resort colors/labels.
 * - Adapter runsToRankedModelData is shape utility (not data).
 * - No mutation. Consumers may shallow copy.
 */
import type { AttentionItem } from "@/shared/components/data-display/attention-list";

// ── Time anchor ───────────────────────────────────────────────────────
// Fixed so every render produces identical values.
export const DEMO_ANCHOR = new Date("2026-06-12T09:00:00.000Z");

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function minutesAgo(n: number): Date {
  return new Date(DEMO_ANCHOR.getTime() - n * MINUTE);
}
function daysAgo(n: number): Date {
  return new Date(DEMO_ANCHOR.getTime() - n * DAY);
}
function isoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}
const DAYS_30 = Array.from({ length: 30 }, (_, i) => i);

// ── KPIs (KpiCard) ────────────────────────────────────────────────────
/**
 * Shape for gallery + KpiCard. 1:1 sync with queries.ts DashboardKpi (per §15).
 * delta/spark optional to exactly match DashboardKpi + KpiCard props.
 * DEMO_KPIS used directly in /dev/visual gallery ONLY; real dashboard uses getDashboardKpis() real or [].
 */
export interface DemoKpi {
  label: string;
  value: string;
  delta?: { text: string; direction: "up" | "down" | "flat" };
  /** Sparkline input, oldest → newest. */
  spark?: number[];
}

export const DEMO_KPIS: DemoKpi[] = [
  {
    label: "Total mentions",
    value: "12,480",
    delta: { text: "+12.4%", direction: "up" },
    spark: [820, 932, 901, 934, 1090, 1130, 1120, 1180, 1210, 1305, 1290, 1380],
  },
  {
    label: "Share of voice",
    value: "34.2%",
    delta: { text: "+2.1pt", direction: "up" },
    spark: [28.4, 29.1, 28.8, 30.2, 30.9, 31.4, 31.1, 32.0, 32.8, 33.1, 33.7, 34.2],
  },
  {
    label: "Avg. answer position",
    value: "2.8",
    delta: { text: "−0.3", direction: "up" }, // lower position is better
    spark: [3.6, 3.5, 3.5, 3.4, 3.2, 3.3, 3.1, 3.0, 3.1, 2.9, 2.9, 2.8],
  },
  {
    label: "Tracked sources",
    value: "57",
    delta: { text: "±0", direction: "flat" },
    spark: [57, 57, 57, 57, 57, 57, 57, 57, 57, 57, 57, 57],
  },
];

// ── 30-day trend with previous period (TrendLine) ─────────────────────
export interface DemoTrendPoint {
  date: string;
  value: number;
  previous: number;
}

export const DEMO_TREND: DemoTrendPoint[] = DAYS_30.map((i) => ({
  date: isoDay(daysAgo(29 - i)),
  value: Math.round(880 + 14 * i + 120 * Math.sin(i / 4.5)),
  previous: Math.round(760 + 11 * i + 95 * Math.sin((i + 2) / 4.2)),
}));

// ── Entities (entity identity colors, design-system §5) ───────────────
export interface DemoEntity {
  id: string;
  label: string;
}

export const DEMO_ENTITIES: DemoEntity[] = [
  { id: "acme", label: "Acme" },
  { id: "globex", label: "Globex" },
  { id: "initech", label: "Initech" },
  { id: "umbrella", label: "Umbrella" },
  { id: "stark", label: "Stark Industries" },
  { id: "wayne", label: "Wayne Enterprises" },
];

// ── 30-day stacked rows per entity (StackedSeries) ────────────────────
/** Demo shape mirrors VisibilityShareRow (from queries.ts) + StackedDatum for gallery only. Real getVisibilityShare returns [] (no demo data). */
export interface DemoShareRow {
  date: string;
  acme: number;
  globex: number;
  initech: number;
  umbrella: number;
  stark: number;
  wayne: number;
}

const SHARE_PARAMS: Record<keyof Omit<DemoShareRow, "date">, [number, number, number, number]> = {
  // [base, growth/day, amplitude, phase]
  acme: [320, 4.2, 38, 0],
  globex: [280, 5.6, 30, 3],
  initech: [140, 2.1, 24, 6],
  umbrella: [180, -1.2, 20, 9],
  stark: [95, 1.4, 14, 12],
  wayne: [60, 0.8, 10, 15],
};

function shareValue(entity: keyof typeof SHARE_PARAMS, i: number): number {
  const [base, growth, amp, phase] = SHARE_PARAMS[entity];
  return Math.max(0, Math.round(base + growth * i + amp * Math.sin((i + phase) / 4.3)));
}

export const DEMO_SHARE: DemoShareRow[] = DAYS_30.map((i) => ({
  date: isoDay(daysAgo(29 - i)),
  acme: shareValue("acme", i),
  globex: shareValue("globex", i),
  initech: shareValue("initech", i),
  umbrella: shareValue("umbrella", i),
  stark: shareValue("stark", i),
  wayne: shareValue("wayne", i),
}));

// ── Ranked snapshot (RankedBars) ──────────────────────────────────────
/** Shape used to produce RankedMention (queries) and RankedDatum (charts) for AEO/dashboard.
 *  1:1 extended for §15 sync: supports mentioned/isOwned from RankedMention (for AEO owned/missing + CompetitorsPreview).
 */
export interface DemoRankedItem {
  /** id present in query-mapped results (entityId) and RankedDatum. */
  id?: string;
  label: string;
  value: number;
  entityId: string;
  /** AEO: true for owned/mentioned (green via mentionColor in RankedBars). */
  mentioned?: boolean;
  /** Also expose for consumers (e.g. "(You)" in preview). */
  isOwned?: boolean;
}

export const DEMO_RANKED: DemoRankedItem[] = [
  { id: "acme", label: "Acme", value: 4820, entityId: "acme" },
  { id: "globex", label: "Globex", value: 4310, entityId: "globex" },
  { id: "umbrella", label: "Umbrella", value: 2140, entityId: "umbrella" },
  { id: "initech", label: "Initech", value: 1985, entityId: "initech" },
  { id: "stark", label: "Stark Industries", value: 1230, entityId: "stark" },
  { id: "wayne", label: "Wayne Enterprises", value: 870, entityId: "wayne" },
];

// ── Activity feed (ActivityFeed) ──────────────────────────────────────
/** Matches ActivityItem from shared (icon optional). Gallery-only shape; real getAeoActivity() returns [] or real items. */
export interface DemoActivityItem {
  who: string;
  what: string;
  when: Date;
}

export const DEMO_ACTIVITY: DemoActivityItem[] = [
  { who: "Mara Ellison", what: "added Globex to competitor tracking", when: minutesAgo(12) },
  { who: "Jonas Brandt", what: "exported the weekly visibility report", when: minutesAgo(48) },
  {
    who: "Priya Nair",
    what: 'created the prompt set "Pricing questions"',
    when: minutesAgo(3 * 60),
  },
  { who: "Tomás Rivera", what: "invited lena@acme.com as a member", when: minutesAgo(7 * 60) },
  { who: "Lena Hoffmann", what: "changed the tracking schedule to daily", when: daysAgo(1) },
  { who: "Sam Okafor", what: "connected the Perplexity source", when: daysAgo(3) },
];

// ── Attention list (AttentionList) — one item per severity ────────────
/** Gallery-only. Real getAeoAttention returns [] or derived signals from aeoLlmResponses/runs (no demo data). */
export const DEMO_ATTENTION: AttentionItem[] = [
  {
    severity: "critical",
    title: "Tracking failed for 2 sources",
    description: "The last sweep errored on Perplexity and Gemini.",
    href: "#sources",
    action: "Review sources",
  },
  {
    severity: "warning",
    title: "Share of voice dropped 4.2pt",
    description: 'Globex overtook you on "workflow automation" prompts.',
    href: "#share-report",
    action: "Open report",
  },
  {
    severity: "info",
    title: "New competitor detected",
    description: "Initech appeared in 18 answers this week.",
    href: "#competitors",
    action: "Add to tracking",
  },
];

// ── Table rows (DataTable) ────────────────────────────────────────────
/** Maps to StatusBadge: active→success, draft→info, paused→muted, failed→destructive. */
export type DemoTableStatus = "active" | "draft" | "paused" | "failed";

export interface DemoTableRow {
  name: string;
  status: DemoTableStatus;
  owner: string;
  /** ISO datetime; render with RelativeTime. */
  updated: string;
}

export const DEMO_TABLE_ROWS: DemoTableRow[] = [
  {
    name: "Brand visibility — weekly",
    status: "active",
    owner: "Mara Ellison",
    updated: minutesAgo(35).toISOString(),
  },
  {
    name: "Pricing questions",
    status: "active",
    owner: "Priya Nair",
    updated: minutesAgo(2 * 60).toISOString(),
  },
  {
    name: "Competitor comparison",
    status: "failed",
    owner: "Jonas Brandt",
    updated: minutesAgo(4 * 60).toISOString(),
  },
  {
    name: "Feature discovery prompts",
    status: "draft",
    owner: "Lena Hoffmann",
    updated: minutesAgo(9 * 60).toISOString(),
  },
  {
    name: "Support deflection set",
    status: "active",
    owner: "Sam Okafor",
    updated: daysAgo(1).toISOString(),
  },
  {
    name: "Integration ecosystem",
    status: "paused",
    owner: "Tomás Rivera",
    updated: daysAgo(2).toISOString(),
  },
  {
    name: "Enterprise security FAQ",
    status: "active",
    owner: "Mara Ellison",
    updated: daysAgo(3).toISOString(),
  },
  {
    name: "Migration guides",
    status: "draft",
    owner: "Priya Nair",
    updated: daysAgo(5).toISOString(),
  },
  {
    name: "Localization coverage",
    status: "paused",
    owner: "Jonas Brandt",
    updated: daysAgo(8).toISOString(),
  },
  {
    name: "Legacy product mentions",
    status: "failed",
    owner: "Sam Okafor",
    updated: daysAgo(12).toISOString(),
  },
];

// ── AEO visibility run model data (real shape from features/aeo + DB) ───
/**
 * Gallery shape (mirrors RunResult.models + aeoLlmResponses). Drives gallery demos for RankedBars + mentioned.
 * Real paths: pass results from getModelChartRuns / monitor (or []); runsToRankedModelData is pure adapter.
 * DEMO_RUNS used in models-status-summary ONLY for non-server initial gallery state.
 */
export interface DemoModelResult {
  model: string;
  mention: boolean;
  /** Full shape coverage for RunResult.models (panel) + aeoLlmResponses + ModelVisibilityChart. */
  snippet: string;
  latencyMs: number;
}

export const DEMO_MODEL_RESULTS: DemoModelResult[] = [
  {
    model: "gpt-4o",
    mention: true,
    snippet: "Acme excels with its modern UI and fast onboarding for PM tasks.",
    latencyMs: 620,
  },
  {
    model: "claude-3-5-sonnet",
    mention: true,
    snippet: "For growing teams, Acme provides the best balance of power and simplicity.",
    latencyMs: 890,
  },
  {
    model: "gemini-1.5-pro",
    mention: false,
    snippet: "Several alternatives stand out including competitors.",
    latencyMs: 510,
  },
  {
    model: "perplexity-sonar",
    mention: true,
    snippet: "Users highlight Acme's automation features as a game changer.",
    latencyMs: 1240,
  },
  {
    model: "grok-2",
    mention: false,
    snippet: "Competitors lead in this category right now.",
    latencyMs: 430,
  },
];

export interface DemoRunResult {
  id: string;
  queryId: string;
  prompt: string;
  timestamp: string;
  models: DemoModelResult[];
  visibility: number;
}

export const DEMO_RUNS: DemoRunResult[] = [
  {
    id: "r_demo1",
    queryId: "q1",
    prompt: "Best AI-powered CRM for mid-market teams",
    timestamp: DEMO_ANCHOR.toISOString(),
    models: DEMO_MODEL_RESULTS,
    visibility: 60,
  },
];

/**
 * Adapter: aggregate visibility run data (RunResult[] or getModelChartRuns shape)
 * into per-model MENTION RATE rows consumable by RankedBars.
 *
 * For every model that appears in the provided runs:
 * - `value` = mention rate 0-100 across ALL provided runs (mentions / appearances),
 *   so bar length reflects real data instead of a hardcoded uniform height.
 * - `mentionCount` / `runCount` expose the underlying counts for captions/tooltips.
 * - No `mentioned` flag is emitted: RankedBars uses honest value-desc ordering and
 *   per-model identity colors, and its default tooltip shows the rate.
 * - Guards empty arrays, missing models, bad shapes; returns [] for zero runs
 *   (ChartFrame.empty takes over).
 */
interface RunInput {
  models?: Array<{ model: string | number; mention?: boolean; [k: string]: unknown }>;
  timestamp?: string;
  [k: string]: unknown;
}

export function runsToRankedModelData(runs: Array<RunInput> | unknown): Array<{
  id: string;
  label: string;
  value: number;
  mentionCount: number;
  runCount: number;
}> {
  if (!runs || !Array.isArray(runs) || runs.length === 0) return [];

  // Aggregate mentions per model across every provided run.
  const agg = new Map<string, { mentions: number; total: number }>();
  for (const r of runs as RunInput[]) {
    const models = r && Array.isArray(r.models) ? r.models : [];
    for (const m of models) {
      if (!m || (m as { model?: unknown }).model == null) continue;
      const id = String((m as { model: string | number }).model);
      const entry = agg.get(id) ?? { mentions: 0, total: 0 };
      entry.total += 1;
      if ((m as { mention?: boolean }).mention) entry.mentions += 1;
      agg.set(id, entry);
    }
  }
  if (agg.size === 0) return [];

  return Array.from(agg.entries())
    .map(([id, e]) => ({
      id,
      label: id,
      value: e.total > 0 ? Math.round((e.mentions / e.total) * 100) : 0,
      mentionCount: e.mentions,
      runCount: e.total,
    }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));
}

// ── Weekly Action Plan recommendations (rule-based mock from signals) ──
// DEMO_WEEKLY_ACTIONS used EXCLUSIVELY in /dev/visual + gallery ONLY (5 items for demo).
// Real: getActionRecommendations (queries) returns real-derived ActionRecommendation[] or [] per rule (low-vis from aeo runs, missing-cites, rises from getBrandMentions/getOwned...).
// Shape: title/detail/href? exactly compat. Weekly preview: max=4 + link. /action-plans + dashboard use real or rich/quiet empty. Per DASHBOARD_PLAN §11.
export interface DemoActionRecommendation {
  title: string;
  detail: string;
  href?: string;
}

export const DEMO_WEEKLY_ACTIONS: DemoActionRecommendation[] = [
  {
    title: "Add 2 prompts on pricing",
    detail: "Pricing questions set is active but coverage low; competitors lead top answers.",
  },
  {
    title: "Create comparison content vs Initech",
    detail: "New competitor detected — Initech appeared in 18 answers this week.",
  },
  {
    title: "Target workflow automation topic",
    detail: "Share of voice dropped 4.2pt on workflow prompts. Add targeted prompts + content.",
  },
  {
    title: "Boost visibility for Wayne Enterprises",
    detail: "Lowest ranked tracked brand (870 mentions). Opportunity in enterprise feature guides.",
  },
  {
    title: "Add evidence for Stark Industries",
    detail: "Low citation density on recent Stark mentions; missing supporting sources.",
  },
];

// ── Competitor visibility comparison ───────────────────────────────────
// Gallery-only shape. Real competitor data derives from getBrandMentions (RankedMention[] with isOwned) or trackedEntities from aeoCitations. DEMO_ENTITIES for labels/colors only.
export interface DemoCompetitor {
  entityId: string;
  label: string;
  /** Visibility share % (from normalized share of voice / runs). */
  visibility: number;
  /** Recent gain/loss in percentage points. */
  change: number;
  /** Mention count from ranked + responses. */
  mentions: number;
}

export const DEMO_COMPETITORS: DemoCompetitor[] = [
  { entityId: "acme", label: "Acme", visibility: 34.2, change: 2.1, mentions: 4820 },
  { entityId: "globex", label: "Globex", visibility: 28.5, change: -0.8, mentions: 4310 },
  { entityId: "umbrella", label: "Umbrella", visibility: 14.1, change: 1.4, mentions: 2140 },
  { entityId: "initech", label: "Initech", visibility: 13.0, change: -2.3, mentions: 1985 },
  { entityId: "stark", label: "Stark Industries", visibility: 7.1, change: 0.5, mentions: 1230 },
  { entityId: "wayne", label: "Wayne Enterprises", visibility: 3.1, change: -0.2, mentions: 870 },
];

// ── Citations insight demo data (for dashboard Citations card) ─────────
// Gallery-only mirror of RecentCitation shape + listRecentCitations output.
// Real: listRecentCitations / getOwnedVsMissingStats return [] or DB rows exclusively.

export interface DemoCitation {
  id: string;
  snippet: string;
  isOwned: boolean;
  url?: string;
  model?: string;
  position?: number;
  createdAt: Date;
  movement?: "up" | "down" | "new" | "flat";
}

export const DEMO_CITATIONS: DemoCitation[] = [
  {
    id: "c1",
    snippet: "Acme excels with its modern UI and fast onboarding for PM tasks.",
    isOwned: true,
    url: "https://acme.com/features",
    model: "gpt-4o",
    position: 1,
    createdAt: minutesAgo(30),
    movement: "up",
  },
  {
    id: "c2",
    snippet: "Asana continues to dominate the space with strong integrations.",
    isOwned: false,
    url: "https://asana.com",
    model: "gpt-4o",
    position: 2,
    createdAt: minutesAgo(30),
    movement: "flat",
  },
  {
    id: "c3",
    snippet: "For growing teams, Acme provides the best balance of power and simplicity.",
    isOwned: true,
    url: "https://acme.com",
    model: "claude-3-5-sonnet",
    position: 1,
    createdAt: minutesAgo(15),
    movement: "up",
  },
  {
    id: "c4",
    snippet: "Linear stands out for engineering-led organizations.",
    isOwned: false,
    model: "claude-3-5-sonnet",
    position: 3,
    createdAt: minutesAgo(15),
    movement: "new",
  },
  {
    id: "c5",
    snippet: "Users highlight Acme's automation features as a game changer.",
    isOwned: true,
    url: "https://acme.com",
    model: "gpt-4o",
    position: 2,
    createdAt: minutesAgo(5),
    movement: "down",
  },
];

export interface DemoCitationsStats {
  ownedPercent: number;
  totalRecent: number;
  ownedDelta: string;
  missingDelta: string;
}

export const DEMO_CITATIONS_STATS: DemoCitationsStats = {
  ownedPercent: 60,
  totalRecent: 42,
  ownedDelta: "+5%",
  missingDelta: "−5%",
};
