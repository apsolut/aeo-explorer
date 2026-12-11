/**
 * Types for AEO features.
 * Keep this free of server-only imports (no db, no env, no tenancy).
 *
 * SECURITY NOTE: AeoAiConfig (full) contains decrypted provider API keys.
 * - Only use full AeoAiConfig on server (inside actions, queries, run handlers).
 * - Never pass, return, or serialize AeoAiConfig key *strings* to the client/browser.
 * - For client components / actions that cross to browser: use AeoAiConfigPublic (booleans for presence).
 * This matches production standards (e.g. Semrush BYOK storage + transport isolation).
 */

export type AeoModel = string;

// Pull activity/attention shapes (pure client-safe from shared) so AeoDashboardOverview has exact types.
import type { ActivityItem } from "@/shared/components/data-display/activity-feed";
import type { AttentionItem } from "@/shared/components/data-display/attention-list";

/**
 * Full server-only AI config shape returned by getAeoAiConfig(ctx).
 * Contains *decrypted* raw key strings when present.
 * MUST NOT reach client (would leak via RSC payload).
 */
export type AeoAiConfig = {
  orgId: string;
  enabledModels: string[];
  openrouterKey: string | null;
  openaiKey: string | null;
  anthropicKey: string | null;
  geminiKey: string | null;
  perplexityKey: string | null;
  xaiKey: string | null;
  /**
   * If true (default), OpenRouter is preferred/primary for routing models (when its key present).
   * When false, direct per-provider keys preferred; OR still used as fallback if no direct for a model.
   * Controls preference in getAeoLlmResponse real calls. First-class switch (OR primary vs direct).
   */
  useOpenRouterAsPrimary: boolean; // first-class: default true (OR primary) vs false (direct per-provider)
  /** Workspace default answer style; null = "short". Non-secret. */
  defaultAnswerStyle: "spartan" | "short" | "detailed" | "raw" | null;
  updatedAt: Date | null;
};

/**
 * Sanitized public shape for client components and cross-boundary actions.
 * Key fields are *presence booleans only* (never the secret values).
 * Matches what getAeoAiConfigAction and ai-models settings page deliver.
 */
export type AeoAiConfigPublic = {
  orgId: string;
  enabledModels: string[];
  openrouterKey: boolean;
  openaiKey: boolean;
  anthropicKey: boolean;
  geminiKey: boolean;
  perplexityKey: boolean;
  xaiKey: boolean;
  useOpenRouterAsPrimary: boolean; // first-class: default true (OR primary) vs false (direct per-provider)
  /** Workspace default answer style; null = "short". Non-secret, safe for client. */
  defaultAnswerStyle: "spartan" | "short" | "detailed" | "raw" | null;
  updatedAt: Date | null;
};

export type ModelSummaryItem = { model: string; visibility: number; count?: number };

export interface AeoCompetitor {
  id: string;
  orgId: string;
  entityId: string;
  name: string;
  aliases: string[];
  website: string | null;
  faviconUrl: string | null;
  isOwned: boolean;
  /** Require exact case when matching this entity's name/aliases in answers. */
  matchCaseSensitive: boolean;
  createdAt: Date | null;
  updatedAt: Date | null;
}

// Dashboard / visibility shared shapes (moved here for client/server hygiene).
// queries.ts re-exports them for backward compat. Components/pages can import from lib/types or queries.
// Keep free of server-only / db / tenancy.

export interface VisibilityShareRow {
  date: string;
  [entityId: string]: string | number;
}

export interface RankedMention {
  id: string;
  label: string;
  value: number;
  entityId: string;
  /** Support for RankedBars `mentioned` prop (AEO owned/brand): true uses mentionColor green. */
  mentioned?: boolean;
  /** Also expose isOwned for consumers that need it (derived). */
  isOwned?: boolean;
  /** Enriched via left join to aeoCompetitors on (orgId, entityId) match; falls back to slug-derived label. */
  faviconUrl?: string | null;
}

export type MonitorOverview = {
  totalQueries: number;
  activeQueries: number;
  recentRuns: number;
  avgVisibility: number | null;
  recentQueries?: Array<{ id: string; prompt: string }>;
  /** Optional last run timestamp (unix sec) for last-sync labels. */
  lastRunAt?: number | null;
};

export type DashboardKpi = {
  label: string;
  value: string;
  delta?: { text: string; direction: "up" | "down" | "flat" };
  spark?: number[];
};

export type AeoProgress = {
  queryCount: number;
  activeCount: number;
  runCount: number;
  citationCount: number;
  responseCount: number;
};

export type ActionRecommendation = { title: string; detail: string; href?: string };

export interface RecentCitation {
  id: string;
  snippet: string | null;
  entityId: string;
  isOwned: boolean;
  model: string;
  createdAt: Date | null;
  /** Optional prompt context joined from visibility run for richer evidence display. */
  prompt?: string | null;
  /** Enriched from aeoCompetitors LEFT JOIN on entityId (real name for Ahrefs-level entity tracking). */
  label?: string | null;
  /** True when the source model answer came from the built-in simulator (sample data). */
  simulated?: boolean;
  /** Source URL the engine cited for this mention, when the answer carried one. */
  citationUrl?: string | null;
}

export interface TrackedEntity {
  id: string;
  label: string;
  /** Enriched from aeoCompetitors when entityId matches (left join). Fallback undefined. */
  faviconUrl?: string | null;
}

export interface AeoDashboardData {
  queryCount: number;
  activeCount: number;
  runCount: number;
  responseCount: number;
  mentionCount: number;
  lastVisibility: number | null;
  mentionRate: number; // 0-100
  recentActivity: Array<{ who: string; what: string; when: Date }>;
}

// Canonical full overview (populated by fetchDashboardOverview). activity/attention use shared types (imported at use site).
export type AeoDashboardOverview = {
  kpis: DashboardKpi[];
  visibility: {
    share: VisibilityShareRow[];
    entities: TrackedEntity[];
    ranked: RankedMention[];
    trend: Array<{ date: string; value: number; previous: number }>;
  };
  activity: ActivityItem[];
  attention: AttentionItem[];
  recommendations: ActionRecommendation[];
  models: ModelSummaryItem[];
  modelRuns: Array<{
    models?: Array<{ model: string; mention: boolean }>;
    timestamp?: string;
    [k: string]: any;
  }>;
  recentCitations: RecentCitation[];
  trackedEntities: TrackedEntity[];
  progress: AeoProgress;
  ownedStats: {
    ownedRate: number;
    totalCitations: number;
    missingProxy: number;
    nonOwnedCount: number;
    ownedCount: number;
  };
  monitorOverview: MonitorOverview;
};

/** Legacy alias */
export type DashboardOverview = AeoDashboardOverview;
