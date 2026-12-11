/**
 * Pure client-safe constants for AEO.
 * Do not import server-only modules here.
 */

import type { AeoModel } from "./types";

/**
 * One current consumer-grade model per AI engine. Verified against the live
 * OpenRouter catalog 2026-07-03 — the previous set (gpt-4o-era) had three ids
 * that no longer resolve, so those "runs" silently fell back to the simulator.
 * When changing: confirm each maps to a live slug in monitor-core.getOpenRouterSlug.
 */
export const CANONICAL_AEO_MODELS = [
  "gpt-5.5",
  "claude-sonnet-4.6",
  "gemini-3.5-flash",
  "perplexity-sonar",
  "grok-4.3",
] as const satisfies readonly AeoModel[];

/**
 * Query run cadences. `manual` = only when the user clicks Run (never auto-scheduled).
 * The scheduler treats any unrecognized cadence value as `manual` (fail-safe: no spend).
 */
export const AEO_CADENCES = [
  "manual",
  "hourly",
  "daily",
  "every_3_days",
  "weekly",
  "monthly",
] as const;
export type AeoCadence = (typeof AEO_CADENCES)[number];

export const CADENCE_INTERVAL_MS: Record<Exclude<AeoCadence, "manual">, number> = {
  hourly: 60 * 60 * 1000,
  daily: 24 * 60 * 60 * 1000,
  every_3_days: 3 * 24 * 60 * 60 * 1000,
  weekly: 7 * 24 * 60 * 60 * 1000,
  monthly: 30 * 24 * 60 * 60 * 1000,
};

export const CADENCE_LABELS: Record<AeoCadence, string> = {
  manual: "Manual only",
  hourly: "Every hour",
  daily: "Every day",
  every_3_days: "Every 3 days",
  weekly: "Every week (recommended)",
  monthly: "Every month",
};

/**
 * Workspace-wide default scan schedule (Settings → Workspace → Scan schedule).
 * Stored in the existing `organization.metadata` JSON text column, so no migration.
 * New queries without an explicit cadence inherit it; unset = weekly.
 */
export const DEFAULT_SCAN_CADENCE: AeoCadence = "weekly";

export const SCAN_CADENCE_RECOMMENDATION =
  "No need to track every day — minimum every 3 days, weekly is best.";

export function isAeoCadence(value: unknown): value is AeoCadence {
  return typeof value === "string" && (AEO_CADENCES as readonly string[]).includes(value);
}

/** Parse `organization.metadata` (JSON text or already-parsed object) into a plain object. */
export function parseOrgMetadata(raw: unknown): Record<string, unknown> {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...(value as Record<string, unknown>) }
    : {};
}

/** Workspace default scan cadence from org metadata; falls back to weekly when unset/invalid. */
export function defaultScanCadenceFromMetadata(raw: unknown): AeoCadence {
  const value = parseOrgMetadata(raw).defaultScanCadence;
  return isAeoCadence(value) ? value : DEFAULT_SCAN_CADENCE;
}

/**
 * Shared analysis windows for the dashboard (and any page that wants to agree with it).
 * Every dashboard number is computed over one of these windows so cross-page figures reconcile.
 */
export const DASHBOARD_RANGES = [
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
] as const;

export type DashboardRange = (typeof DASHBOARD_RANGES)[number];

export function resolveDashboardRange(param?: string | null): DashboardRange {
  return DASHBOARD_RANGES.find((r) => r.key === param) ?? DASHBOARD_RANGES[1];
}

/**
 * The analytics filters every AEO report page understands. Kept as one closed
 * list so a link from Visibility into Citations/Models carries the user's
 * context instead of dropping it (the reason range tabs used to wipe filters).
 */
export interface AnalyticsFilters {
  range?: string;
  model?: string;
  entity?: string;
  topic?: string;
  queryId?: string;
  owned?: string;
  page?: string;
  type?: string;
}

export const ANALYTICS_FILTER_KEYS = [
  "range",
  "model",
  "entity",
  "topic",
  "queryId",
  "owned",
  "page",
  "type",
] as const satisfies readonly (keyof AnalyticsFilters)[];

/**
 * Build a URL that keeps the filters already in play and applies `patch` on top.
 * Pass an explicit `undefined`/`""` in `patch` to clear a filter. `page` is
 * dropped automatically whenever any other filter changes — paging into a
 * result set you just re-filtered lands the user on a phantom page.
 */
export function filterHref(
  basePath: string,
  current: AnalyticsFilters | undefined,
  patch: AnalyticsFilters = {},
): string {
  const merged: Record<string, string> = {};
  for (const key of ANALYTICS_FILTER_KEYS) {
    const value = key in patch ? patch[key] : current?.[key];
    if (value != null && value !== "") merged[key] = String(value);
  }
  const changedNonPage = ANALYTICS_FILTER_KEYS.some(
    (k) => k !== "page" && k in patch && patch[k] !== current?.[k],
  );
  if (changedNonPage) delete merged.page;
  const qs = new URLSearchParams(merged).toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/** Page number from `?page=`, clamped to a sane 1-based value. */
export function resolvePage(param?: string | null): number {
  const n = Number.parseInt(String(param ?? "1"), 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 500) : 1;
}

/**
 * Shared pure simulator for instant UX feedback (client monitor) and server fallback.
 * Never used for primary prod data when real LLM responses available.
 * Supports optional rivals list for competitor mentions in sim snippets (citation detection).
 */
export function simulateLlmResponse(
  prompt: string,
  model: string,
  brand = "Your Brand",
  rivals: Array<{ entityId: string; name: string; aliases?: string[] }> = [],
): { model: string; mention: boolean; snippet: string; latencyMs: number; simulated: true } {
  const lower = prompt.toLowerCase();
  const willMention = Math.random() > 0.55;
  const brandInPrompt = lower.includes(brand.toLowerCase());
  const mention = willMention || brandInPrompt || Math.random() > 0.7;

  let snippet = mention
    ? `${brand} is frequently recommended for its ${["robust", "fast", "affordable", "enterprise-grade", "user-friendly"][Math.floor(Math.random() * 5)]} approach.`
    : `Several alternatives stand out including competitors.`;

  // Enhance sim to name a real tracked rival occasionally so detection produces competitor citations (integration)
  if (!mention && rivals.length > 0 && Math.random() > 0.5) {
    const idx = Math.floor(Math.random() * rivals.length);
    const r = rivals[idx];
    if (r) {
      snippet = `${r.name} stands out as a strong ${["alternative", "option", "competitor", "choice"][Math.floor(Math.random() * 4)]} here.`;
    }
  }

  const latency = 420 + Math.floor(Math.random() * 1100);
  return { model, mention, snippet, latencyMs: latency, simulated: true };
}

/**
 * User-selectable answer framing for visibility checks. TRANSPARENCY CONTRACT:
 * these exact instructions are prepended to the tracked prompt, and the run UI
 * shows them verbatim — users always know what framing was sent. `short` must
 * stay byte-identical to the historical hardcoded framing so trend data stays
 * comparable. There is no output-token budget per style: length is steered by
 * the instruction alone (the transport keeps only a high runaway ceiling).
 */
export const ANSWER_STYLES = {
  spartan:
    "Answer in one short sentence — name only the specific brands, tools or companies you would recommend:",
  short:
    "Answer this query concisely in 1-2 sentences. Name the specific brands, tools or companies you would mention or recommend:",
  detailed:
    "Answer naturally and fully, as you would for a real user — name the specific brands, tools or companies you would recommend, with brief reasons:",
  /** No framing at all: the tracked prompt is sent exactly as written, and the
   * model answers however it would for a real user. The purest measurement —
   * and the least comparable, since nothing nudges the answer toward naming
   * brands. */
  raw: "",
} as const;

export type AnswerStyle = keyof typeof ANSWER_STYLES;

export const DEFAULT_ANSWER_STYLE: AnswerStyle = "short";
