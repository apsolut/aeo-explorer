import "server-only";

import { and, asc, count, desc, eq, gte, inArray, isNotNull, ne, or, sql } from "drizzle-orm";
import { env } from "@/lib/config/env";
import * as schema from "@/lib/db/schema";
import { decryptKey, sanitizeKeyForClient } from "@/lib/security/encrypt";
import type { AppContext } from "@/lib/tenancy/context";
import { getOrgDb } from "@/lib/tenancy/db";

// Dashboard aggregate cache for production scale (Ahrefs/Semrush parity).
// - Short TTL (45s) to keep loads snappy without staleness issues.
// - In-memory fallback per-process (dev / single instance).
// - When UPSTASH_REDIS_REST_URL + TOKEN present, uses @upstash/redis for cross-instance / serverless durability.
//   Keys: `dash:${orgId}:${name}`. Explicit bust on runs.
// See rate-limit/fixed-window.ts for the same lazy dynamic import pattern.
const DASH_TTL_MS = 45_000;
const DASH_CACHE_PREFIX = "dash";
const DASH_MAX_MEM_ENTRIES = 500; // bound memory at beta scale across orgs (per process)

type DashCacheEntry = { at: number; val: any };

const __dashMemCache = new Map<string, DashCacheEntry>();

let redisDashCache: any = null; // lazy Ratelimit-style
let redisDashReady = false;

function cacheKey(ctx: AppContext, name: string) {
  return `${ctx.org.id}:${name}`;
}

async function getUpstashRedis() {
  if (redisDashCache) return redisDashCache;
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) return null;
  try {
    const { Redis } = await import("@upstash/redis");
    const redis = Redis.fromEnv();
    redisDashCache = redis;
    if (!redisDashReady) {
      redisDashReady = true;
      console.info("[dash-cache] using durable Upstash Redis backend for production scale");
    }
    return redis;
  } catch (e) {
    console.warn("[dash-cache] Upstash unavailable, falling back to in-memory", e);
    return null;
  }
}

async function getCached<T>(ctx: AppContext, name: string): Promise<T | null> {
  const now = Date.now();
  const k = cacheKey(ctx, name);
  const fullKey = `${DASH_CACHE_PREFIX}:${k}`;

  // Mem fast path first (populated from redis hits + direct sets for same-instance speed)
  const memHit = __dashMemCache.get(k);
  if (memHit && now - memHit.at < DASH_TTL_MS) return memHit.val as T;

  // Try Redis first (production) — setex already expires server-side but double-check client TTL
  const redis = await getUpstashRedis();
  if (redis) {
    try {
      const raw = await redis.get(fullKey);
      if (raw) {
        // Upstash may return string or parsed; normalize
        const entry = typeof raw === "string" ? JSON.parse(raw) : raw;
        if (entry && now - (entry.at || 0) < DASH_TTL_MS) {
          // Populate mem for subsequent fast hits within TTL window (reduces Upstash RTT on hot instance)
          __dashMemCache.set(k, { at: entry.at || now, val: entry.val });
          return entry.val as T;
        }
      }
    } catch {} // SEC-30: best-effort redis get (dash cache infra); falls to mem; no org data, Turso remote compat.
  }

  // Fallback in-memory — sweep then check (keeps mem bounded under many orgs)
  sweepDashMem(now);
  const hit = __dashMemCache.get(k);
  if (hit && now - hit.at < DASH_TTL_MS) return hit.val as T;
  return null;
}

async function setCached(ctx: AppContext, name: string, val: any) {
  const now = Date.now();
  const k = cacheKey(ctx, name);
  const fullKey = `${DASH_CACHE_PREFIX}:${k}`;
  const entry: DashCacheEntry = { at: now, val };

  const redis = await getUpstashRedis();
  if (redis) {
    try {
      // setex with seconds
      await redis.setex(fullKey, Math.ceil(DASH_TTL_MS / 1000), JSON.stringify(entry));
      // Always update mem too: fast path for same-instance subsequent loads (mitigates Upstash per-hit latency)
      __dashMemCache.set(k, entry);
      return;
    } catch {} // SEC-30: best-effort redis setex (dash cache); falls to mem; Turso remote safe.
  }

  // Memory (sweep first for hygiene at scale)
  sweepDashMem(now);
  __dashMemCache.set(k, entry);
}

/** Sweep expired entries from in-mem cache (bounded, called on hot paths). Mirrors rate-limit hygiene. */
function sweepDashMem(now: number = Date.now()) {
  for (const [k, e] of __dashMemCache) {
    if (now - e.at >= DASH_TTL_MS) __dashMemCache.delete(k);
  }
  // Hard cap: drop oldest if still over (simple, not perfect LRU)
  if (__dashMemCache.size > DASH_MAX_MEM_ENTRIES) {
    const excess = __dashMemCache.size - DASH_MAX_MEM_ENTRIES;
    let dropped = 0;
    for (const k of __dashMemCache.keys()) {
      __dashMemCache.delete(k);
      if (++dropped >= excess) break;
    }
  }
}

/** Bust dashboard cache for org. Works for both memory and Redis. */
export async function bustDashboardCache(ctx: AppContext) {
  const prefix = `${ctx.org.id}:`;

  // Memory first (fast, always): remove org's keys + sweep
  for (const k of Array.from(__dashMemCache.keys())) {
    if (k.startsWith(prefix)) __dashMemCache.delete(k);
  }
  sweepDashMem();

  // Redis bust (best effort DEL known keys; only "overview" is cached today).
  // For scale: delete the primary + any future names; best-effort (no KEYS scan to avoid perf hit on redis).
  const redis = await getUpstashRedis();
  if (redis) {
    try {
      const candidates = [
        "overview",
        "snapshot:7",
        "snapshot:30",
        "snapshot:90",
        "leaderboard:7",
        "leaderboard:30",
        "leaderboard:90",
      ];
      for (const name of candidates) {
        const k = `${DASH_CACHE_PREFIX}:${ctx.org.id}:${name}`;
        await redis.del(k);
      }
    } catch {} // SEC-30: best-effort redis bust (no org db here); Turso remote safe.
  }
}

// No DEMO_* imported anywhere in queries (strictly real aeo* tables or []/0/null per contract). Real pivots: aeoCitations / aeoCompetitors joins in getVisibilityShare/getBrandMentions/getTracked. DEMO_* exclusively gallery + cosmetic final labels (never in prod queries/pages).

// Shared component types for activity/attention (data-driven sections)
import type { ActivityItem } from "@/shared/components/data-display/activity-feed";
import type { AttentionItem } from "@/shared/components/data-display/attention-list";

// Re-export pure constants and types from client-safe modules so server code
// can keep importing from queries.ts, while client code imports directly
// from lib/* to avoid pulling server-only modules.
import { scoredCitation, scoredResponse, scoredRunVisibility } from "./lib/scored-answers";
import { CANONICAL_AEO_MODELS } from "./lib/constants";
import { domainOf } from "./report-queries";
import type {
  ActionRecommendation,
  AeoAiConfig,
  AeoAiConfigPublic,
  AeoCompetitor,
  AeoDashboardData,
  AeoDashboardOverview,
  AeoModel,
  AeoProgress,
  DashboardKpi,
  ModelSummaryItem,
  MonitorOverview,
  RankedMention,
  RecentCitation,
  TrackedEntity,
  VisibilityShareRow,
} from "./lib/types";

export type { AeoAiConfig, AeoAiConfigPublic, AeoCompetitor, AeoModel, ModelSummaryItem };
export { CANONICAL_AEO_MODELS };

/* =========================
   COMPLETE EXPORTED TYPES (per DASHBOARD_PLAN §15) + Segment 15 audit/verify/improve (GOD MODE)
   - MonitorOverview, DashboardKpi, AeoDashboardData, RankedMention, VisibilityShareRow,
     AeoProgress, ActionRecommendation, ModelSummaryItem, RecentCitation, TrackedEntity,
     + AeoAiConfig, AeoModel (for AI Models Config)
     (inferred bundle from fetchDashboardOverview)
   - All used by dashboard + AEO comps + shared (KpiCard, RankedBars/RankedDatum, StackedSeries, WeeklyActionPlanPreview, etc).
   - 1:1 sync: real return types align with gallery/demo shapes (for labels/colors only) + component props.
   - NO DEMO inside queries (strict real aeo* or []/0/null). Cosmetic DEMO_* labels/colors exclusively in gallery (/dev/visual); prod pages derive from real data or omit.
   - Central: fetchDashboardOverview (parallel real aeo* ONLY per §12). All get* / fetch* covered.
   - Verified: shapes, types exported (AeoDashboardOverview + legacy), strict zeros.
   ========================= */

// Types re-exported from lib/types (pure client-safe shapes; queries.ts previously defined them inline next to server-only import).
// Consumers (pages, dashboard lib, components) continue to import from here for compat.
export type {
  ActionRecommendation,
  AeoDashboardData,
  AeoDashboardOverview,
  AeoProgress,
  DashboardKpi,
  DashboardOverview,
  MonitorOverview,
  RankedMention,
  RecentCitation,
  TrackedEntity,
  VisibilityShareRow,
} from "./lib/types";

// (Aeo* types previously inlined here; now centralized in lib/types.ts to keep "server-only" from leaking into type consumers.)

// Lightweight row types to reduce `as any` casts while working with drizzle select results (timestamps are unix seconds)
interface CountRow {
  count: number | null;
}
interface AggRow {
  total?: number | null;
  owned?: number | null;
  mentioned?: number | null;
}
interface CitationAggRow {
  date: string;
  entityId: string;
  cnt: number;
}
interface RunAggRow {
  avgVisibility: number | null;
  completedAt: number | null;
  prompt?: string | null;
}

interface LlmModelAgg {
  model: string;
  total: number;
  mentioned: number;
}

/**
 * Share of voice data for StackedSeries. Real pivots strictly from aeoCitations (entityId + createdAt counts, 30d).
 * Returns [] on zero (callers + ChartFrame.empty canonical decide EmptyState). No demo inside queries.
 * Derive keys in fetchVisibilityData for entities when tracked absent.
 */
export async function getVisibilityShare(
  ctx: AppContext,
  days = 30,
): Promise<VisibilityShareRow[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const sinceSec = Math.floor((Date.now() - Math.max(1, days) * 86400000) / 1000);
  try {
    // Enhanced date bucketing with strftime for reliable YYYY-MM-DD grouping on unix timestamps (seconds)
    const rows = await db
      .select({
        date: sql<string>`strftime('%Y-%m-%d', ${schema.aeoCitations.createdAt}, 'unixepoch')`.as(
          "date",
        ),
        entityId: schema.aeoCitations.entityId,
        cnt: sql<number>`count(*)`.as("cnt"),
      })
      .from(schema.aeoCitations)
      .where(
        and(
          eq(schema.aeoCitations.orgId, orgId),
          gte(schema.aeoCitations.createdAt, sinceSec),
          scoredCitation(),
        ),
      )
      .groupBy(sql`date`, schema.aeoCitations.entityId)
      .orderBy(sql`date`);

    if (rows.length === 0) {
      return []; // strict [] ; callers decide EmptyState (no demo in query)
    }
    const byDate: Record<string, VisibilityShareRow> = {};
    const seen = new Set<string>();
    for (const r of rows as CitationAggRow[]) {
      const d = r.date;
      const eid = String(r.entityId);
      seen.add(eid);
      if (!byDate[d]) byDate[d] = { date: d } as VisibilityShareRow;
      const prev = (byDate[d][eid] as number) || 0;
      byDate[d][eid] = prev + (r.cnt || 0);
    }
    const result = Object.values(byDate);
    // ensure zeros only for actually seen real entities from aeoCitations (no demo data mixed; labels from real or slug derive)
    const entityList = Array.from(seen);
    for (const row of result) {
      for (const eid of entityList) {
        if (row[eid] === undefined) row[eid] = 0;
      }
    }
    return result;
  } catch (err) {
    if (env.NODE_ENV !== "production") {
      console.warn("[aeo-queries] getVisibilityShare error (returning [])", err);
    }
    return [];
  }
}

/**
 * Ranked mentions from aeoCitations (brand vs competitors). Real pivot: counts + isOwned sum per entityId from aeoCitations (30d).
 * Populates mentioned/isOwned for RankedBars + mentionColor (green for owned), CompetitorsPreview filter !isOwned, action plan rises, visibility primary.
 * Returns [] on zero rows. isOwned is core branding flag for "You" vs rivals.
 * Labels pure-derived from aeo* + slug; no DEMO anywhere in data layer.
 */
export async function getBrandMentions(ctx: AppContext, days = 30): Promise<RankedMention[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const sinceSec = Math.floor((Date.now() - Math.max(1, days) * 86400000) / 1000);
  try {
    // LEFT JOIN aeoCompetitors to enrich name + faviconUrl when entityId matches; group safe for 1:1.
    const rows = await db
      .select({
        entityId: schema.aeoCitations.entityId,
        value: sql<number>`count(*)`.as("value"),
        owned: sql<number>`sum(case when ${schema.aeoCitations.isOwned} then 1 else 0 end)`.as(
          "owned",
        ),
        compName: schema.aeoCompetitors.name,
        compFavicon: schema.aeoCompetitors.faviconUrl,
      })
      .from(schema.aeoCitations)
      .leftJoin(
        schema.aeoCompetitors,
        and(
          eq(schema.aeoCompetitors.orgId, schema.aeoCitations.orgId),
          eq(schema.aeoCompetitors.entityId, schema.aeoCitations.entityId),
        ),
      )
      .where(
        and(
          eq(schema.aeoCitations.orgId, orgId),
          gte(schema.aeoCitations.createdAt, sinceSec),
          scoredCitation(),
        ),
      )
      .groupBy(
        schema.aeoCitations.entityId,
        schema.aeoCompetitors.name,
        schema.aeoCompetitors.faviconUrl,
      );

    if (!rows.length) {
      return [];
    }
    // Pure label derivation (no DEMO import or data inside queries; final fallbacks elsewhere).
    // Enrich label + favicon from competitor left join if present, else fallback slug logic.
    const toLabel = (eid: string) =>
      String(eid)
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
    return (rows as any[])
      .map((r) => {
        const compName = r.compName as string | null | undefined;
        const compFav = (r.compFavicon ?? null) as string | null;
        return {
          id: r.entityId,
          label: compName || toLabel(r.entityId),
          value: r.value ?? 0,
          entityId: r.entityId,
          // isOwned drives "(You)" labeling only. Never set `mentioned` here: these are
          // citation rows, so every entity in the list WAS mentioned — flagging competitors
          // as not-mentioned made RankedBars paint them "– missing" and fake-pin the owned
          // brand to the top regardless of value.
          isOwned: (r.owned ?? 0) > 0,
          faviconUrl: compFav,
        };
      })
      .sort((a, b) => b.value - a.value);
  } catch {
    return [];
  }
}

/**
 * Owned (your brand citations) vs missing stats, sourced strictly from aeoCitations.isOwned + aeoLlmResponses (orgId filter only).
 * Returns REAL ownedStats: {ownedRate, totalCitations, missingProxy, nonOwnedCount, ownedCount} (rate/total/missing/nonOwned).
 * Uses 30d window (aligned to getBrandMentions/getVisibilityShare) for trustworthy recent intelligence layer; zeros when no rows.
 * Primary counts from recent citations.isOwned; llm mention rate only as secondary fallback (no createdAt).
 * listRecentCitations joins ensure prompt/snippet/model for hub. isOwned drives branding (OWNED vs MISSING).
 * No fakes. Plans (getActionRecommendations) use these real signals or return [] for clean empty.
 */
export async function getOwnedVsMissingStats(ctx: AppContext): Promise<{
  ownedRate: number;
  totalCitations: number;
  missingProxy: number;
  nonOwnedCount: number;
  ownedCount: number;
}> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const _sinceDate = Math.floor((Date.now() - 30 * 86400000) / 1000);
  try {
    // One metric, one window: owned share of aeoCitations in the last 30 days.
    // The old fallback substituted an ALL-TIME response mention rate under the same
    // "ownedRate" name when the window had no citations, producing headers like
    // "62% owned (0/100)" — different numbers for the same org on different pages.
    // Zero citations now honestly reads as 0 across every consumer.
    const [citStats] = await db
      .select({
        total: count(),
        owned: sql<number>`sum(case when ${schema.aeoCitations.isOwned} then 1 else 0 end)`.as(
          "owned",
        ),
      })
      .from(schema.aeoCitations)
      .where(
        and(
          scoredCitation(),
          eq(schema.aeoCitations.orgId, orgId),
          gte(schema.aeoCitations.createdAt, Math.floor((Date.now() - 30 * 86400000) / 1000)),
        ),
      )
      .catch(() => [{} as any]);

    const totalCit = Number((citStats as any)?.total ?? 0);
    const owned = Number((citStats as any)?.owned ?? 0);
    const rate = totalCit > 0 ? Math.round((owned / totalCit) * 100) : 0;

    return {
      ownedRate: rate,
      totalCitations: totalCit,
      missingProxy: totalCit > 0 ? 100 - rate : 0,
      nonOwnedCount: Math.max(0, totalCit - owned),
      ownedCount: owned,
    };
  } catch {
    return { ownedRate: 0, totalCitations: 0, missingProxy: 0, nonOwnedCount: 0, ownedCount: 0 };
  }
}

/* =========================
   MONITOR + DASHBOARD HELPERS (preserve existing API)
   DASHBOARD_PLAN.md §7: getMonitorOverview supplies exact fields for MonitorStrip:
   totalQueries, activeQueries, recentRuns, avgVisibility, lastRunAt (unix sec), recentQueries[]
   Segment 7 exclusive: real-only (aeoQueries + aeoVisibilityRuns). []/0/null on zero data.
   hasData decision (active > 0) lives in consumer. No demo numbers here.
   ========================= */

export async function getMonitorOverview(ctx: AppContext): Promise<MonitorOverview> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    // PERF: parallel independent counts + recent slices (was serial N+1 style).
    const [totalRow, activeRow, qRows, runCountRow, rRows] = await Promise.all([
      db
        .select({ count: count() })
        .from(schema.aeoQueries)
        .where(eq(schema.aeoQueries.orgId, orgId))
        .catch(() => [{} as any]),
      db
        .select({ count: count() })
        .from(schema.aeoQueries)
        .where(and(eq(schema.aeoQueries.orgId, orgId), eq(schema.aeoQueries.isActive, true)))
        .catch(() => [{} as any]),
      db
        .select({
          id: schema.aeoQueries.id,
          prompt: schema.aeoQueries.prompt,
          isActive: schema.aeoQueries.isActive,
        })
        .from(schema.aeoQueries)
        .where(eq(schema.aeoQueries.orgId, orgId))
        .orderBy(desc(schema.aeoQueries.createdAt))
        .limit(3)
        .catch(() => []),
      db
        .select({ count: count() })
        .from(schema.aeoVisibilityRuns)
        .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
        .catch(() => [{} as any]),
      db
        .select({
          id: schema.aeoVisibilityRuns.id,
          avgVisibility: scoredRunVisibility(),
          completedAt: schema.aeoVisibilityRuns.completedAt,
        })
        .from(schema.aeoVisibilityRuns)
        .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
        .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
        .limit(100)
        .catch(() => []),
    ]);

    const totalQueries = (totalRow[0] as CountRow | undefined)?.count ?? 0;
    const activeQueries = (activeRow[0] as CountRow | undefined)?.count ?? 0;
    const recentRuns = (runCountRow[0] as CountRow | undefined)?.count ?? 0;

    // Runs with no real answer (sample / failed / skipped engines only) are left out.
    const rTyped = (rRows as RunAggRow[]).filter((r) => r.avgVisibility != null);
    const avg = rTyped.length
      ? Math.round(rTyped.reduce((s, r) => s + (Number(r.avgVisibility) || 0), 0) / rTyped.length)
      : null;

    let lastRunAt: number | null = null;
    if (rTyped.length > 0) {
      const ca: any = rTyped[0]?.completedAt;
      if (ca != null) {
        lastRunAt =
          ca instanceof Date
            ? Math.floor((ca as any).getTime() / 1000)
            : typeof ca === "number"
              ? ca
              : Number(ca) || null;
      }
    }

    return {
      totalQueries,
      activeQueries,
      recentRuns,
      avgVisibility: avg,
      lastRunAt,
      recentQueries: (qRows as any[]).slice(0, 3).map((q: any) => ({ id: q.id, prompt: q.prompt })),
    };
  } catch {
    // Exact shape required by MonitorOverview + MonitorStrip (DASHBOARD_PLAN §7). Zeroes trigger canonical empty.
    return {
      totalQueries: 0,
      activeQueries: 0,
      recentRuns: 0,
      avgVisibility: null,
      lastRunAt: null,
      recentQueries: [],
    };
  }
}

export async function listAeoQueries(ctx: AppContext) {
  const db = getOrgDb(ctx);
  try {
    const rows = await db
      .select()
      .from(schema.aeoQueries)
      .where(eq(schema.aeoQueries.orgId, ctx.org.id))
      .orderBy(desc(schema.aeoQueries.createdAt))
      .limit(50);

    // Last run per prompt. One grouped query rather than a lookup per row —
    // the monitor list is the page where you decide what to run next, and
    // "when did this last run?" is the whole basis for that decision.
    const lastRuns = await db
      .select({
        queryId: schema.aeoVisibilityRuns.queryId,
        lastRunAt: sql<number>`max(${schema.aeoVisibilityRuns.completedAt})`.as("lastRunAt"),
        runs: count(),
      })
      .from(schema.aeoVisibilityRuns)
      .where(eq(schema.aeoVisibilityRuns.orgId, ctx.org.id))
      .groupBy(schema.aeoVisibilityRuns.queryId);

    const byQuery = new Map(
      (lastRuns as Array<Record<string, unknown>>).map((r) => [
        String(r.queryId),
        { lastRunAt: Number(r.lastRunAt) || null, runs: Number(r.runs) || 0 },
      ]),
    );

    return rows.map((r) => ({
      ...r,
      lastRunAt: byQuery.get(String(r.id))?.lastRunAt ?? null,
      runs: byQuery.get(String(r.id))?.runs ?? 0,
    }));
  } catch (err) {
    if (env.NODE_ENV !== "production") {
      console.warn("[aeo-queries] listAeoQueries error (returning [])", err);
    }
    return [];
  }
}

/** Distinct non-empty topics across this org's queries — powers topic suggest/pick on /monitor. */
export async function listAeoTopics(ctx: AppContext): Promise<string[]> {
  const db = getOrgDb(ctx);
  try {
    const rows = await db
      .selectDistinct({ topic: schema.aeoQueries.topic })
      .from(schema.aeoQueries)
      .where(
        and(
          eq(schema.aeoQueries.orgId, ctx.org.id),
          isNotNull(schema.aeoQueries.topic),
          ne(schema.aeoQueries.topic, ""),
        ),
      )
      .orderBy(asc(schema.aeoQueries.topic))
      .limit(100);
    // Trim + dedupe post-trim (DISTINCT is exact-match; "SEO " and "SEO" should collapse)
    const seen = new Set<string>();
    const out: string[] = [];
    for (const r of rows) {
      const t = (r.topic ?? "").trim();
      const key = t.toLowerCase();
      if (t && !seen.has(key)) {
        seen.add(key);
        out.push(t);
      }
    }
    return out;
  } catch (err) {
    if (env.NODE_ENV !== "production") {
      console.warn("[aeo-queries] listAeoTopics error (returning [])", err);
    }
    return [];
  }
}

export type QueryPerformancePoint = {
  /** YYYY-MM-DD day bucket */
  date: string;
  runs: number;
  /** Avg visibility 0-100 across the bucket's runs */
  visibility: number;
  ownedCitations: number;
  totalCitations: number;
};

export type QueryPerformance = {
  query: {
    id: string;
    prompt: string;
    topic: string | null;
    isActive: boolean;
    cadence: string;
    createdAt: number;
  };
  summary: {
    runs: number;
    avgVisibility: number | null;
    ownedCitations: number;
    totalCitations: number;
    lastRunAt: number | null;
  };
  daily: QueryPerformancePoint[];
  models: Array<{ model: string; responses: number; mentions: number; mentionRate: number }>;
  recentRuns: Array<{ id: string; completedAt: number | null; avgVisibility: number | null }>;
  /**
   * The most recent run's answers, verbatim. Every other figure here is a rate;
   * this is the only place the actual text is readable — and the only way to see
   * what an engine said when it named nobody, since a non-mention produces no
   * citation row to read it from.
   */
  latestAnswers: Array<{
    model: string;
    mention: boolean;
    simulated: boolean;
    /** What the provider reported running — null for older rows. */
    providerModel: string | null;
    /** "openrouter" or "direct:<provider>" — null for older rows. */
    providerRoute: string | null;
    latencyMs: number | null;
    text: string;
    completedAt: number | null;
  }>;
  /**
   * Answers for every fetched run in the window, keyed by run id — powers the
   * expandable history under "Recent runs". A run older than the fetch limit
   * has no entry (the UI says so instead of pretending it was empty).
   */
  runAnswers: Record<string, QueryPerformance["latestAnswers"]>;
};

/**
 * Per-query performance over a time window — powers /monitor/[queryId] detail page.
 * Real only: aeo_visibility_runs (visibility per run) + aeo_citations (owned vs total counts)
 * + aeo_llm_responses (per-model mention rates), all org + query scoped.
 * days <= 0 means all time. Returns null when the query doesn't exist for this org (or on error).
 */
export async function getQueryPerformance(
  ctx: AppContext,
  queryId: string,
  days = 30,
): Promise<QueryPerformance | null> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    const [q] = await db
      .select()
      .from(schema.aeoQueries)
      .where(and(eq(schema.aeoQueries.id, queryId), eq(schema.aeoQueries.orgId, orgId)))
      .limit(1);
    if (!q) return null;

    const since = days > 0 ? Math.floor((Date.now() - days * 86400000) / 1000) : 0;
    const runWindow = () =>
      and(
        eq(schema.aeoVisibilityRuns.orgId, orgId),
        eq(schema.aeoVisibilityRuns.queryId, queryId),
        gte(schema.aeoVisibilityRuns.completedAt, since),
      );

    const [dailyRuns, dailyCites, modelRows, recentRuns] = await Promise.all([
      db
        .select({
          date: sql<string>`strftime('%Y-%m-%d', ${schema.aeoVisibilityRuns.completedAt}, 'unixepoch')`.as(
            "date",
          ),
          runs: count(),
          visibility: sql<number>`round(avg(${scoredRunVisibility()}))`.as("visibility"),
        })
        .from(schema.aeoVisibilityRuns)
        .where(runWindow())
        .groupBy(sql`date`)
        .orderBy(sql`date`),
      db
        .select({
          date: sql<string>`strftime('%Y-%m-%d', ${schema.aeoCitations.createdAt}, 'unixepoch')`.as(
            "date",
          ),
          total: count(),
          owned: sql<number>`sum(case when ${schema.aeoCitations.isOwned} then 1 else 0 end)`.as(
            "owned",
          ),
        })
        .from(schema.aeoCitations)
        .where(
          and(
            scoredCitation(),
            eq(schema.aeoCitations.orgId, orgId),
            eq(schema.aeoCitations.queryId, queryId),
            gte(schema.aeoCitations.createdAt, since),
          ),
        )
        .groupBy(sql`date`)
        .orderBy(sql`date`),
      db
        .select({
          model: schema.aeoLlmResponses.model,
          responses: count(),
          mentions:
            sql<number>`sum(case when ${schema.aeoLlmResponses.mention} then 1 else 0 end)`.as(
              "mentions",
            ),
        })
        .from(schema.aeoLlmResponses)
        .innerJoin(
          schema.aeoVisibilityRuns,
          eq(schema.aeoVisibilityRuns.id, schema.aeoLlmResponses.runId),
        )
        .where(and(eq(schema.aeoLlmResponses.orgId, orgId), runWindow(), scoredResponse()))
        .groupBy(schema.aeoLlmResponses.model)
        .orderBy(asc(schema.aeoLlmResponses.model)),
      db
        .select({
          id: schema.aeoVisibilityRuns.id,
          completedAt: schema.aeoVisibilityRuns.completedAt,
          avgVisibility: scoredRunVisibility(),
        })
        .from(schema.aeoVisibilityRuns)
        .where(runWindow())
        .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
        .limit(50),
    ]);

    // The answers themselves. Everything else on this page is a rate; this is
    // the only place you can read what an engine actually SAID — including
    // when it named nobody, which the citation trail can never show because
    // no citation row exists for a non-mention.
    //
    // Scoped to exactly the runs listed above rather than a flat row cap: a
    // global limit covers "50 runs × however many engines you happen to run",
    // so adding engines silently stopped older runs from expanding and quietly
    // dropped them out of Compare runs. Bounded by the 50-run list either way.
    const listedRunIds = (recentRuns as Array<{ id: string }>).map((r) => r.id).filter(Boolean);
    const answerRows = listedRunIds.length
      ? await db
          .select({
            runId: schema.aeoLlmResponses.runId,
            model: schema.aeoLlmResponses.model,
            mention: schema.aeoLlmResponses.mention,
            simulated: schema.aeoLlmResponses.simulated,
            providerModel: schema.aeoLlmResponses.providerModel,
            providerRoute: schema.aeoLlmResponses.providerRoute,
            latencyMs: schema.aeoLlmResponses.latencyMs,
            text: schema.aeoLlmResponses.responseText,
            completedAt: schema.aeoVisibilityRuns.completedAt,
          })
          .from(schema.aeoLlmResponses)
          .innerJoin(
            schema.aeoVisibilityRuns,
            and(
              eq(schema.aeoVisibilityRuns.orgId, orgId),
              eq(schema.aeoVisibilityRuns.id, schema.aeoLlmResponses.runId),
            ),
          )
          .where(
            and(
              eq(schema.aeoLlmResponses.orgId, orgId),
              inArray(schema.aeoLlmResponses.runId, listedRunIds),
            ),
          )
          .orderBy(desc(schema.aeoVisibilityRuns.completedAt), asc(schema.aeoLlmResponses.model))
      : [];

    // Merge run + citation day buckets into a single chart-friendly series
    const byDate = new Map<string, QueryPerformancePoint>();
    for (const r of dailyRuns as any[]) {
      // A day with no real answers has no visibility to plot (not 0%).
      if (r.visibility == null) continue;
      byDate.set(r.date, {
        date: r.date,
        runs: Number(r.runs ?? 0),
        visibility: Number(r.visibility),
        ownedCitations: 0,
        totalCitations: 0,
      });
    }
    for (const c of dailyCites as any[]) {
      const cur = byDate.get(c.date) ?? {
        date: c.date,
        runs: 0,
        visibility: 0,
        ownedCitations: 0,
        totalCitations: 0,
      };
      cur.ownedCitations = Number(c.owned ?? 0);
      cur.totalCitations = Number(c.total ?? 0);
      byDate.set(c.date, cur);
    }
    const daily = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));

    const totalRuns = daily.reduce((s, d) => s + d.runs, 0);
    // Days whose runs had no real answer carry visibility null: leave them out.
    const scoredDays = daily.filter((d) => d.visibility != null);
    const scoredDayRuns = scoredDays.reduce((s, d) => s + d.runs, 0);
    const weightedVis = scoredDays.reduce((s, d) => s + Number(d.visibility) * d.runs, 0);

    const models = (modelRows as any[])
      .map((m) => {
        const responses = Number(m.responses ?? 0);
        const mentions = Number(m.mentions ?? 0);
        return {
          model: String(m.model),
          responses,
          mentions,
          mentionRate: responses > 0 ? Math.round((mentions / responses) * 100) : 0,
        };
      })
      .sort((a, b) => b.mentionRate - a.mentionRate);

    const latestRunId = recentRuns[0]?.id ? String(recentRuns[0].id) : null;

    // Shared row mapper for latestAnswers + the per-run history map.
    const mapAnswerRow = (r: any) => ({
      model: String(r.model),
      mention: !!r.mention,
      simulated: !!r.simulated,
      providerModel: r.providerModel ? String(r.providerModel) : null,
      providerRoute: r.providerRoute ? String(r.providerRoute) : null,
      latencyMs: r.latencyMs != null ? Number(r.latencyMs) : null,
      text: String(r.text ?? ""),
      completedAt: r.completedAt != null ? Number(r.completedAt) : null,
    });

    return {
      query: {
        id: q.id,
        prompt: q.prompt,
        topic: q.topic ?? null,
        isActive: !!q.isActive,
        cadence: q.cadence,
        createdAt: Number(q.createdAt),
      },
      summary: {
        runs: totalRuns,
        avgVisibility: scoredDayRuns > 0 ? Math.round(weightedVis / scoredDayRuns) : null,
        ownedCitations: daily.reduce((s, d) => s + d.ownedCitations, 0),
        totalCitations: daily.reduce((s, d) => s + d.totalCitations, 0),
        lastRunAt: recentRuns[0]?.completedAt != null ? Number(recentRuns[0].completedAt) : null,
      },
      daily,
      models,
      recentRuns: (recentRuns as any[]).map((r) => ({
        id: r.id,
        completedAt: r.completedAt != null ? Number(r.completedAt) : null,
        avgVisibility: r.avgVisibility != null ? Math.round(Number(r.avgVisibility)) : null,
      })),
      // Headline section shows the most recent run's answers; the full window's
      // answers are ALSO returned grouped by run, so history is browsable.
      latestAnswers: (answerRows as any[])
        .filter((r) => !latestRunId || String(r.runId) === latestRunId)
        .map(mapAnswerRow),
      runAnswers: (answerRows as any[]).reduce<Record<string, ReturnType<typeof mapAnswerRow>[]>>(
        (acc, r) => {
          const runId = String(r.runId);
          if (!acc[runId]) acc[runId] = [];
          acc[runId].push(mapAnswerRow(r));
          return acc;
        },
        {},
      ),
    };
  } catch (err) {
    if (env.NODE_ENV !== "production") {
      console.warn("[aeo-queries] getQueryPerformance error (returning null)", err);
    }
    return null;
  }
}

/**
 * Proper centralized data layer for the full AEO dashboard.
 * Aggregates from aeo_* tables using ctx (and orgId from it).
 * Used for KPIs, monitor stats, mention rates, last visibility, recent activity.
 * Returns safe numeric values (no demo fallbacks here — callers decide demo for viz).
 */
export async function getAeoDashboardData(ctx: AppContext): Promise<AeoDashboardData> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id; // explicit per task directive
  try {
    // PERF: parallelize counts.
    const [qCountRes, rCountRes, respRes, mentRes, qRowsRes] = await Promise.all([
      db
        .select({ count: count() })
        .from(schema.aeoQueries)
        .where(eq(schema.aeoQueries.orgId, orgId))
        .catch(() => [{} as any]),
      db
        .select({ count: count() })
        .from(schema.aeoVisibilityRuns)
        .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
        .catch(() => [{} as any]),
      db
        .select({ count: count() })
        .from(schema.aeoLlmResponses)
        .where(eq(schema.aeoLlmResponses.orgId, orgId))
        .catch(() => [{} as any]),
      db
        .select({ count: count() })
        .from(schema.aeoLlmResponses)
        .where(
          and(
            eq(schema.aeoLlmResponses.orgId, orgId),
            eq(schema.aeoLlmResponses.mention, true),
            scoredResponse(),
          ),
        )
        .catch(() => [{} as any]),
      db
        .select({ isActive: schema.aeoQueries.isActive })
        .from(schema.aeoQueries)
        .where(eq(schema.aeoQueries.orgId, orgId))
        .catch(() => []),
    ]);
    const queryCount = (qCountRes[0] as CountRow | undefined)?.count ?? 0;
    const runCount = (rCountRes[0] as CountRow | undefined)?.count ?? 0;
    const responseCount = (respRes[0] as CountRow | undefined)?.count ?? 0;
    const mentionCount = (mentRes[0] as CountRow | undefined)?.count ?? 0;
    const qAct = qRowsRes as Array<{ isActive: boolean | number }>;
    const activeCount = qAct.filter((q) => !!q.isActive).length;

    const lastVisRows = await db
      .select({
        avgVisibility: scoredRunVisibility(),
        completedAt: schema.aeoVisibilityRuns.completedAt,
      })
      .from(schema.aeoVisibilityRuns)
      .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
      .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
      .limit(1);
    const lv = lastVisRows[0] as RunAggRow | undefined;
    const lastVis = lv?.avgVisibility != null ? Math.round(lv.avgVisibility) : null;

    const mentionRate = responseCount > 0 ? Math.round((mentionCount / responseCount) * 100) : 0;

    // recent activity aggregated directly from aeo_visibility_runs
    const actRows = await db
      .select({
        prompt: schema.aeoVisibilityRuns.prompt,
        avgVisibility: scoredRunVisibility(),
        completedAt: schema.aeoVisibilityRuns.completedAt,
      })
      .from(schema.aeoVisibilityRuns)
      .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
      .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
      .limit(6);
    const recentActivity = (actRows as RunAggRow[]).map((r) => {
      const ca: any = r.completedAt;
      const ms =
        ca instanceof Date
          ? ca.getTime()
          : typeof ca === "number"
            ? ca > 1e10
              ? ca
              : ca * 1000
            : Number(ca) * 1000 || 0;
      const when = ca ? new Date(ms) : new Date();
      return {
        who: "Visibility check",
        what: `run for "${(r.prompt || "query").slice(0, 40)}" → ${r.avgVisibility != null ? Math.round(r.avgVisibility) : 0}%`,
        when,
      };
    });

    return {
      queryCount,
      activeCount,
      runCount,
      responseCount,
      mentionCount,
      lastVisibility: lastVis,
      mentionRate,
      recentActivity,
    };
  } catch {
    return {
      queryCount: 0,
      activeCount: 0,
      runCount: 0,
      responseCount: 0,
      mentionCount: 0,
      lastVisibility: null,
      mentionRate: 0,
      recentActivity: [],
    };
  }
}

/* =========================
   FULL DATA LAYER PER DASHBOARD_PLAN (canonical get* names)
   - Real aggregates from aeoQueries / aeoVisibilityRuns / aeoLlmResponses / aeoCitations
   - Org scoped via getOrgDb(ctx)
   - Strict real [] / 0 / null when no rows / errors (new orgs show canonical EmptyState via callers)
   - Exported types
   ========================= */

export async function getAeoProgress(ctx: AppContext): Promise<AeoProgress> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    // PERF: parallel counts (was 5+ serial queries). Active derived from lightweight select.
    const [qCountRow, rCountRow, cCountRow, respCountRow, qRows] = await Promise.all([
      db
        .select({ count: count() })
        .from(schema.aeoQueries)
        .where(eq(schema.aeoQueries.orgId, orgId))
        .catch(() => [{} as any]),
      db
        .select({ count: count() })
        .from(schema.aeoVisibilityRuns)
        .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
        .catch(() => [{} as any]),
      db
        .select({ count: count() })
        .from(schema.aeoCitations)
        .where(and(eq(schema.aeoCitations.orgId, orgId), scoredCitation()))
        .catch(() => [{} as any]),
      db
        .select({ count: count() })
        .from(schema.aeoLlmResponses)
        .where(eq(schema.aeoLlmResponses.orgId, orgId))
        .catch(() => [{} as any]),
      db
        .select({ isActive: schema.aeoQueries.isActive })
        .from(schema.aeoQueries)
        .where(eq(schema.aeoQueries.orgId, orgId))
        .catch(() => []),
    ]);

    const qAct = qRows as Array<{ isActive: boolean | number }>;
    const activeCount = qAct.filter((q) => !!q.isActive).length;

    return {
      queryCount: (qCountRow[0] as CountRow | undefined)?.count ?? 0,
      activeCount,
      runCount: (rCountRow[0] as CountRow | undefined)?.count ?? 0,
      citationCount: (cCountRow[0] as CountRow | undefined)?.count ?? 0,
      responseCount: (respCountRow[0] as CountRow | undefined)?.count ?? 0,
    };
  } catch {
    return { queryCount: 0, activeCount: 0, runCount: 0, citationCount: 0, responseCount: 0 };
  }
}

export async function getAeoActivity(ctx: AppContext): Promise<ActivityItem[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    // Segment 6 (DASHBOARD_PLAN §6): getAeoActivity — recent aeoVisibilityRuns only. Returns [] on zero rows.
    // who="Monitor swarm" (system; per spec). Real only, no DEMO_ in this path.
    const rows = await db
      .select({
        prompt: schema.aeoVisibilityRuns.prompt,
        avgVisibility: scoredRunVisibility(),
        completedAt: schema.aeoVisibilityRuns.completedAt,
      })
      .from(schema.aeoVisibilityRuns)
      .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
      .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
      .limit(8);
    if (rows.length === 0) {
      return [];
    }
    return (rows as RunAggRow[]).map((r) => {
      const ca: any = r.completedAt;
      const ms =
        ca instanceof Date
          ? ca.getTime()
          : typeof ca === "number"
            ? ca > 1e10
              ? ca
              : ca * 1000
            : Number(ca) * 1000 || 0;
      const when = ca ? new Date(ms) : new Date();
      return {
        who: "Visibility check",
        what: `visibility run for "${String(r.prompt || "query").slice(0, 32)}" → ${r.avgVisibility != null ? Math.round(r.avgVisibility) : 0}%`,
        when,
      };
    });
  } catch {
    return [];
  }
}

export async function getAeoAttention(ctx: AppContext): Promise<AttentionItem[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const items: AttentionItem[] = [];
  try {
    // PERF: parallel the 3 data sources (was serial) for attention.
    // Segment 6 per DASHBOARD_PLAN §6: getAeoAttention — low visibility/competitor spikes derived from recent aeoVisibilityRuns + aeoCitations + aeoLlmResponses.
    // Pure real: [] when no qualifying rows. Derive severity. "who" handled in feed (Monitor swarm). No DEMO_.
    const _sinceSpike = Math.floor((Date.now() - 7 * 86400000) / 1000);
    const [recentRunsRes, aggRes, cRowsRes] = await Promise.all([
      db
        .select({
          prompt: schema.aeoVisibilityRuns.prompt,
          avgVisibility: scoredRunVisibility(),
        })
        .from(schema.aeoVisibilityRuns)
        .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
        .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
        .limit(20)
        .catch(() => []),
      db
        .select({
          total: count(),
          mentioned:
            sql<number>`sum(case when ${schema.aeoLlmResponses.mention} then 1 else 0 end)`.as(
              "mentioned",
            ),
        })
        .from(schema.aeoLlmResponses)
        .where(and(eq(schema.aeoLlmResponses.orgId, orgId), scoredResponse()))
        .catch(() => [{} as any]),
      db
        .select({
          entityId: schema.aeoCitations.entityId,
          isOwned: schema.aeoCitations.isOwned,
        })
        .from(schema.aeoCitations)
        .where(
          and(
            scoredCitation(),
            eq(schema.aeoCitations.orgId, orgId),
            gte(schema.aeoCitations.createdAt, Math.floor((Date.now() - 7 * 86400000) / 1000)),
          ),
        )
        .limit(200)
        .catch(() => []),
    ]);

    const recentRuns = recentRunsRes as RunAggRow[];
    const lowVisRuns = recentRuns.filter((r) => (r.avgVisibility ?? 100) < 45);
    if (lowVisRuns.length > 0) {
      const worst = lowVisRuns.reduce((a, b) =>
        (a.avgVisibility ?? 100) < (b.avgVisibility ?? 100) ? a : b,
      );
      const vis = Math.round(worst.avgVisibility ?? 0);
      items.push({
        severity: vis < 25 ? "critical" : "warning",
        title:
          lowVisRuns.length > 1
            ? `${lowVisRuns.length} low-visibility runs`
            : "Low visibility query",
        description: `"${String(worst.prompt || "query").slice(0, 42)}..." at ${vis}%`,
        href: `/app/${ctx.org.slug}/monitor`,
        action: "Review in Monitor",
      });
    }

    const agg: any = (aggRes as any)[0] || {};
    const total = (agg as CountRow | undefined)?.count ?? (agg as AggRow | undefined)?.total ?? 0;
    const ment = (agg as AggRow | undefined)?.mentioned ?? 0;
    const rate = total > 2 ? Math.round((ment / total) * 100) : 0;
    if (rate > 0 && rate < 40 && items.length < 3) {
      items.push({
        severity: rate < 25 ? "critical" : "warning",
        title: "Low brand mention rate",
        description: `Only ${rate}% of LLM responses mention your brand.`,
        href: `/app/${ctx.org.slug}/citations`,
        action: "Explore citations",
      });
    }

    // Competitor spikes (PLAN §6): from recent aeoCitations non-owned. Real counts only; spike if top non-owned recent count high.
    if (items.length < 3) {
      const cRows = cRowsRes as any[];
      const compCounts: Record<string, number> = {};
      let totalComp = 0;
      for (const r of cRows) {
        if (!r.isOwned) {
          const eid = String(r.entityId || "competitor");
          compCounts[eid] = (compCounts[eid] || 0) + 1;
          totalComp++;
        }
      }
      if (totalComp > 0) {
        const top = Object.entries(compCounts).sort((a, b) => b[1] - a[1])[0];
        if (top && top[1] >= 3 && top[1] > Math.max(1, Math.floor(totalComp / 3))) {
          const label = top[0].replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
          items.push({
            severity: top[1] >= 8 ? "critical" : "warning",
            title: "Competitor spike",
            description: `${label} cited ${top[1]}× in recent responses.`,
            href: `/app/${ctx.org.slug}/competitors`,
            action: "Review competitors",
          });
        }
      }
    }

    // No forced info item: return real signals or empty for quiet empty state + CTA in UI
    return items.slice(0, 3);
  } catch {
    return [];
  }
}

export async function getActionRecommendations(ctx: AppContext): Promise<ActionRecommendation[]> {
  const db = getOrgDb(ctx);
  const orgSlug = ctx.org.slug;
  try {
    // Real-only rule-based generator (multi-source signals powered by multi-LLM swarm runs): low-vis (aeoVisibilityRuns), missing-cites (getOwnedVsMissingStats from aeoCitations), rises (getBrandMentions), weak models (getModelsSummary from aeoLlmResponses).
    // All data exclusively from runAllActiveQueries inserts (detectMentionedEntities + mr.mention + real/sim snippets) → aeo* tables. Citations-hub + plans populated only on real run data.
    // Real items or []. Never DEMO (DEMO_WEEKLY only /dev/visual/gallery). Shape: {title, detail, href?} compat with DemoActionRecommendation.
    // Preview usage caps at max=4 + link. Returns [] on zero signals or error. Empty fallbacks in preview/page.
    const recs: ActionRecommendation[] = [];

    // PERF: parallel independent signals for recs (lowvis direct, stats, mentions, models). getOwned/getBrand were seq before.
    // 30d window on runs too for alignment with cites  (real signals from recent swarm runs only).
    const sinceRuns = Math.floor((Date.now() - 30 * 86400000) / 1000);
    const [runsRes, stats, mentions, modelStats] = await Promise.all([
      db
        .select({
          queryId: schema.aeoVisibilityRuns.queryId,
          avgVisibility: scoredRunVisibility(),
          prompt: schema.aeoVisibilityRuns.prompt,
          completedAt: schema.aeoVisibilityRuns.completedAt,
        })
        .from(schema.aeoVisibilityRuns)
        .where(
          and(
            eq(schema.aeoVisibilityRuns.orgId, ctx.org.id),
            gte(schema.aeoVisibilityRuns.completedAt, sinceRuns),
          ),
        )
        .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
        .limit(100)
        .catch(() => []),
      getOwnedVsMissingStats(ctx).catch(() => ({ totalCitations: 0, ownedRate: 0 }) as any),
      getBrandMentions(ctx).catch(() => [] as any),
      getModelsSummary(ctx).catch(() => [] as any),
    ]);

    // Count distinct QUERIES whose latest run in the window is low-visibility —
    // counting raw runs inflated the number (N runs of one query read as N problems).
    const latestByQuery = new Map<string, any>();
    for (const r of runsRes as any[]) {
      const qid = String(r.queryId ?? "");
      if (qid && !latestByQuery.has(qid)) latestByQuery.set(qid, r); // rows are newest-first
    }
    const lowVisQueries = [...latestByQuery.values()].filter((r) => (r.avgVisibility ?? 100) < 50);
    if (lowVisQueries.length > 0) {
      const sample = String((lowVisQueries[0] as any)?.prompt || "query").slice(0, 36);
      recs.push({
        title: `Target ${lowVisQueries.length} low-visibility ${lowVisQueries.length === 1 ? "query" : "queries"}`,
        detail: `Add focused content and prompts for queries below 50% visibility (e.g. "${sample}…").`,
        href: `/app/${orgSlug}/monitor`,
      });
    }

    if (stats.totalCitations > 0 && stats.ownedRate < 45) {
      const d = `Competitors lead citations (${stats.ownedRate}% owned). Publish supporting pages and evidence.`;
      recs.push({ title: "Boost owned citations", detail: d, href: `/app/${orgSlug}/citations` });
    }

    if (mentions.length > 0) {
      const sorted = [...mentions].sort((a, b) => b.value - a.value);
      const top = sorted[0];
      // Only claim a competitor threat when we genuinely know which brand is "you" —
      // the old fallback (least-cited brand) made this rec fire for almost every org.
      const owned = sorted.find((m) => !!m.isOwned);
      if (
        top &&
        owned &&
        top.entityId !== owned.entityId &&
        top.value > Math.max(1, owned.value || 0) * 0.8
      ) {
        // A 30-day total is a level, not a trend — say what we measured, not "gaining/rise".
        recs.push({
          title: `${top.label} is cited more than you`,
          detail: `${top.label} has ${top.value} mentions vs your ${owned.value} in the last 30 days. Differentiate and target comparison prompts.`,
          href: `/app/${orgSlug}/competitors`,
        });
      }
    }

    // Multi-source signals: low model mention rate from aeoLlmResponses (via getModelsSummary, all-time)
    const weak = (modelStats as any[]).filter((m) => (m.visibility ?? 100) < 40);
    if (weak.length > 0 && recs.length < 4) {
      const m = weak[0];
      recs.push({
        title: `Improve coverage on ${m.model}`,
        detail: `${m.model} mentions you in only ${m.visibility}% of its answers so far. Test new prompts and content variants.`,
        href: `/app/${orgSlug}/models`,
      });
    }

    // No padding ever. Real recs or [] → WeeklyActionPlanPreview handles quiet; /action-plans uses rich EmptyState.
    // Enforce max 4 for preview + link contract (PLAN §11 + task). Multi-LLM swarm signals (vis + cites + models + mentions).
    return recs.slice(0, 4);
  } catch {
    return [];
  }
}

/** getModelsSummary: STRICT real-only aggregation (DASHBOARD_PLAN.md §9 Models Banner/Chart).
 *  - Real agg exclusively from aeoLlmResponses (model + mention) per org.
 *  - visibility % = round(mentioned / total * 100) exact per model observed in runs.
 *  - Returns [] when zero aeoLlmResponses rows (strict empty → callers/components empty).
 *  - When data present: returns ONLY models observed in DB with exact mention-rate visibility %.
 *    NO defaults, no padding inside query. Callers (ModelsStatusSummary, ModelVisibilityChart, /models page) handle fallbacks or empty.
 *  - Real visibility % per model + runs shape or []. Used for banner grid + RankedBars via getModelChartRuns.
 *  - Pure from aeoLlmResponses. (Segment 9 exclusive)
 */
export async function getModelsSummary(ctx: AppContext): Promise<ModelSummaryItem[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    // Strict real: per-model visibility = mention rate % from aeoLlmResponses aggregates.
    // Zero rows or error → []. Real observed models only (no canonical padding).
    const rows = await db
      .select({
        model: schema.aeoLlmResponses.model,
        total: count(),
        mentioned:
          sql<number>`sum(case when ${schema.aeoLlmResponses.mention} then 1 else 0 end)`.as(
            "mentioned",
          ),
      })
      .from(schema.aeoLlmResponses)
      .where(and(eq(schema.aeoLlmResponses.orgId, orgId), scoredResponse()))
      .groupBy(schema.aeoLlmResponses.model);

    const realRows = rows || [];
    if (realRows.length === 0) {
      return []; // Strict [] — no aeoLlmResponses. Callers show empty + /monitor link.
    }
    return (realRows as LlmModelAgg[]).map((r) => {
      const total = Number(r.total) || 0;
      const vis = total > 0 ? Math.round(((r.mentioned || 0) / total) * 100) : 0;
      return {
        model: String(r.model || "unknown"),
        visibility: vis,
        count: total,
      };
    });
  } catch {
    return [];
  }
}

/**
 * Real run-shaped data for ModelVisibilityChart (and dashboard model section) — DASHBOARD_PLAN.md §9.
 * Real agg: latest aeoVisibilityRuns (by completedAt) + joined aeoLlmResponses (model, mention boolean).
 * Produces exact shape: { models: [{model, mention}], timestamp? }[]  (or [] when zero runs/llmResponses).
 * Strict [] on zero → ModelVisibilityChart + ChartFrame empty.
 * Feeds runsToRankedModelData (uniform value + mentioned for mentionColor green=mentioned).
 * Real visibility % (from getModelsSummary) + this runs shape. Segment 9 exclusive, no demo.
 */
export async function getModelChartRuns(
  ctx: AppContext,
  limit = 5,
): Promise<
  Array<{
    id?: string;
    queryId?: string;
    prompt?: string | null;
    models?: Array<{ model: string; mention: boolean; [k: string]: any }>;
    timestamp?: string;
    [k: string]: any;
  }>
> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    const latestRuns = await db
      .select({
        id: schema.aeoVisibilityRuns.id,
        queryId: schema.aeoVisibilityRuns.queryId,
        prompt: schema.aeoVisibilityRuns.prompt,
        completedAt: schema.aeoVisibilityRuns.completedAt,
      })
      .from(schema.aeoVisibilityRuns)
      .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
      .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
      .limit(Math.max(1, Math.min(50, limit)));

    if (!latestRuns.length) return [];

    // Batched to avoid N+1: single query for responses of all latest runIds using inArray (perf win at scale).
    const runIds = latestRuns.map((r: any) => r.id).filter(Boolean);
    const allResps =
      runIds.length > 0
        ? await db
            .select({
              runId: schema.aeoLlmResponses.runId,
              model: schema.aeoLlmResponses.model,
              mention: schema.aeoLlmResponses.mention,
              latencyMs: schema.aeoLlmResponses.latencyMs,
              simulated: schema.aeoLlmResponses.simulated,
              providerRoute: schema.aeoLlmResponses.providerRoute,
              // A peek, not the answer: the monitor list is a control surface
              // and full answers for 50 runs would be megabytes over the wire.
              // Truncated in SQL so the bytes never leave the database.
              snippet: sql<string>`substr(${schema.aeoLlmResponses.responseText}, 1, 600)`.as(
                "snippet",
              ),
            })
            .from(schema.aeoLlmResponses)
            .where(
              and(
                inArray(schema.aeoLlmResponses.runId, runIds),
                eq(schema.aeoLlmResponses.orgId, orgId),
              ),
            )
        : [];

    // Group responses by runId in JS (cheap)
    const respsByRun: Record<
      string,
      Array<{
        model: string | null;
        mention: boolean | number | null;
        latencyMs?: number | null;
        simulated?: boolean | number | null;
        providerRoute?: string | null;
        snippet?: string | null;
      }>
    > = {};
    for (const r of allResps as any[]) {
      const rid = String(r.runId);
      if (!respsByRun[rid]) respsByRun[rid] = [];
      respsByRun[rid].push({
        model: r.model,
        mention: r.mention,
        latencyMs: r.latencyMs,
        simulated: r.simulated,
        providerRoute: r.providerRoute ?? null,
        snippet: r.snippet ?? null,
      });
    }

    const items: Array<{
      id?: string;
      queryId?: string;
      prompt?: string | null;
      models: Array<{ model: string; mention: boolean }>;
      timestamp?: string;
    }> = [];
    for (const run of latestRuns as Array<{
      id: string;
      queryId?: string;
      prompt?: string | null;
      completedAt: number | Date | null;
    }>) {
      const resps = respsByRun[run.id] || [];
      const models = resps.map((r) => ({
        model: String(r.model || "unknown"),
        mention: !!r.mention,
        latencyMs: r.latencyMs != null ? Number(r.latencyMs) : null,
        simulated: !!r.simulated,
        providerRoute: r.providerRoute ? String(r.providerRoute) : null,
        snippet: r.snippet ?? null,
      }));
      let ts: string | undefined;
      const ca: any = run.completedAt;
      if (ca != null) {
        const ms =
          ca instanceof Date
            ? ca.getTime()
            : typeof ca === "number"
              ? ca > 1e10
                ? ca
                : ca * 1000
              : Number(ca) * 1000 || 0;
        ts = new Date(ms || 0).toISOString();
      }
      items.push({
        id: run.id,
        queryId: run.queryId,
        prompt: run.prompt ?? null,
        models,
        timestamp: ts,
      });
    }
    return items;
  } catch {
    return [];
  }
}

/* =========================
   AI Models Config (AeoAiConfigs table)
   getAeoAiConfig + getEffectiveAeoModels per task.
   Uses aeo_ai_configs (orgId PK, enabledModels json[], openrouterKey + etc).
   Always org-scoped via getOrgDb. Returns sensible defaults when no row.
   ========================= */

/**
 * Get the org's AEO AI config row (or null). Always [] for enabled if unset.
 * Real DB lookup; []/null on missing or error (no throw).
 */
export async function getAeoAiConfig(ctx: AppContext): Promise<AeoAiConfig | null> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    const rows = await db
      .select({
        orgId: schema.aeoAiConfigs.orgId,
        enabledModels: schema.aeoAiConfigs.enabledModels,
        openrouterKey: schema.aeoAiConfigs.openrouterKey,
        openaiKey: schema.aeoAiConfigs.openaiKey,
        anthropicKey: schema.aeoAiConfigs.anthropicKey,
        geminiKey: schema.aeoAiConfigs.geminiKey,
        perplexityKey: schema.aeoAiConfigs.perplexityKey,
        xaiKey: schema.aeoAiConfigs.xaiKey,
        useOpenRouterAsPrimary:
          sql<number>`coalesce(${schema.aeoAiConfigs.useOpenRouterAsPrimary}, 1)`.as(
            "useOpenRouterAsPrimary",
          ),
        updatedAt: schema.aeoAiConfigs.updatedAt,
      })
      .from(schema.aeoAiConfigs)
      .where(eq(schema.aeoAiConfigs.orgId, orgId))
      .limit(1);

    const r = rows[0] as any;
    if (!r) return null;
    // Best-effort separate read: the column lands with migration 0024, and code
    // deploys before a human applies it. Pre-migration this query fails and the
    // default stays null ("short") — everything else keeps working.
    let defaultAnswerStyle: AeoAiConfig["defaultAnswerStyle"] = null;
    try {
      const [styleRow] = await db
        .select({ v: schema.aeoAiConfigs.defaultAnswerStyle })
        .from(schema.aeoAiConfigs)
        .where(eq(schema.aeoAiConfigs.orgId, orgId))
        .limit(1);
      const v = styleRow?.v;
      if (v === "spartan" || v === "short" || v === "detailed" || v === "raw") {
        defaultAnswerStyle = v;
      }
    } catch {
      /* column not migrated yet — treat as unset */
    }
    const enabled = Array.isArray(r.enabledModels)
      ? r.enabledModels.filter((m: any) => typeof m === "string")
      : [];
    const ua: any = r.updatedAt;
    const updatedAt =
      ua != null
        ? ua instanceof Date
          ? ua
          : typeof ua === "number"
            ? new Date(ua > 1e10 ? ua : ua * 1000)
            : null
        : null;
    return {
      orgId: String(r.orgId),
      enabledModels: enabled,
      // Decrypt only for server-side use (never sent to client)
      openrouterKey: decryptKey(r.openrouterKey) ?? null,
      openaiKey: decryptKey(r.openaiKey) ?? null,
      anthropicKey: decryptKey(r.anthropicKey) ?? null,
      geminiKey: decryptKey(r.geminiKey) ?? null,
      perplexityKey: decryptKey(r.perplexityKey) ?? null,
      xaiKey: decryptKey(r.xaiKey) ?? null,
      useOpenRouterAsPrimary:
        r.useOpenRouterAsPrimary !== undefined ? !!r.useOpenRouterAsPrimary : true,
      defaultAnswerStyle,
      updatedAt,
    };
  } catch {
    return null;
  }
}

/**
 * Sanitize full (decrypted) server config for delivery to client.
 * Converts key strings -> boolean presence flags. Central place for "never client keys".
 * Used by getAeoAiConfigAction + ai-models settings page (avoids duplication).
 * Guarantees: AeoAiConfigPublic has booleans only; full AeoAiConfig (with strings) stays server-only.
 */
export function sanitizeAeoAiConfigForClient(full: AeoAiConfig | null): AeoAiConfigPublic | null {
  if (!full) return null;
  return {
    orgId: full.orgId,
    enabledModels: full.enabledModels,
    openrouterKey: sanitizeKeyForClient(full.openrouterKey),
    openaiKey: sanitizeKeyForClient(full.openaiKey),
    anthropicKey: sanitizeKeyForClient(full.anthropicKey),
    geminiKey: sanitizeKeyForClient(full.geminiKey),
    perplexityKey: sanitizeKeyForClient(full.perplexityKey),
    xaiKey: sanitizeKeyForClient(full.xaiKey),
    useOpenRouterAsPrimary: !!full.useOpenRouterAsPrimary,
    defaultAnswerStyle: full.defaultAnswerStyle ?? null,
    updatedAt: full.updatedAt,
  };
}

/**
 * Effective models list for this org's AEO runs.
 * If config row + non-empty enabledModels → that array (filtered valid).
 * Else → copy of CANONICAL_AEO_MODELS.
 * NOTE: This decides *which models to invoke* (for runAll + /models display).
 * Routing (OR primary vs direct via useOpenRouterAsPrimary flag) + key presence decided *inside* getAeoLlmResponse (actions.ts).
 * Keys presence does NOT filter the list (real or sim per call). Matches UI effective list.
 * Flag (default true) is independent of which models are enabled; getEffective only uses enabledModels.
 * Central for sim + future real calls (keep sim behavior).
 */
export async function getEffectiveAeoModels(ctx: AppContext): Promise<AeoModel[]> {
  try {
    const cfg = await getAeoAiConfig(ctx);
    if (cfg && Array.isArray(cfg.enabledModels) && cfg.enabledModels.length > 0) {
      // only keep strings that look like model ids (loose)
      const filtered = cfg.enabledModels.filter((m) => typeof m === "string" && m.length > 1);
      if (filtered.length > 0) return [...filtered]; // always fresh copy for callers (swarm/cites/plans)
    }
    return [...CANONICAL_AEO_MODELS];
  } catch {
    return [...CANONICAL_AEO_MODELS];
  }
}

export async function listRecentCitations(ctx: AppContext, limit = 5): Promise<RecentCitation[]> {
  const db = getOrgDb(ctx);
  try {
    // Improved joins: aeoCitations + left aeoVisibilityRuns (prompt) + left aeoLlmResponses (model match for snippet fallback)
    // + LEFT JOIN aeoCompetitors on (orgId, entityId) for name + isOwned enrichment.
    // Citations hub uses aeoCitations + isOwned via LEFT JOIN (snapshot + current comp flag).
    // Uses sql coalesce for robust snippet from citation or llm responseText. Real only.
    // Returns recent with model/prompt/snippet/createdAt/isOwned + label for CitationsHub + subpage. Multi-LLM per-run model rows preserved via model match.
    const rows = await db
      .select({
        id: schema.aeoCitations.id,
        snippet: sql<
          string | null
        >`coalesce(${schema.aeoCitations.snippet}, substr(${schema.aeoLlmResponses.responseText}, 1, 200))`.as(
          "snippet",
        ),
        entityId: schema.aeoCitations.entityId,
        isOwned: schema.aeoCitations.isOwned,
        model: schema.aeoCitations.model,
        createdAt: schema.aeoCitations.createdAt,
        citationUrl: schema.aeoCitations.citationUrl,
        prompt: schema.aeoVisibilityRuns.prompt,
        compName: schema.aeoCompetitors.name,
        // Citations hub / list: aeoCitations + isOwned via LEFT JOIN (snapshot primary; current comp flag fallback for display enrichment)
        compIsOwned: schema.aeoCompetitors.isOwned,
        simulated: schema.aeoLlmResponses.simulated,
      })
      .from(schema.aeoCitations)
      .leftJoin(
        schema.aeoVisibilityRuns,
        eq(schema.aeoVisibilityRuns.id, schema.aeoCitations.runId),
      )
      .leftJoin(
        schema.aeoLlmResponses,
        and(
          eq(schema.aeoLlmResponses.runId, schema.aeoCitations.runId),
          eq(schema.aeoLlmResponses.model, schema.aeoCitations.model),
        ),
      )
      .leftJoin(
        schema.aeoCompetitors,
        and(
          eq(schema.aeoCompetitors.orgId, schema.aeoCitations.orgId),
          eq(schema.aeoCompetitors.entityId, schema.aeoCitations.entityId),
        ),
      )
      .where(eq(schema.aeoCitations.orgId, ctx.org.id))
      .orderBy(desc(schema.aeoCitations.createdAt))
      .limit(Math.max(1, Math.min(200, limit)));
    if (!rows || rows.length === 0) {
      return [];
    }
    // Dedup after possible join fan-out on (run, model)
    const seen = new Set<string>();
    const mapped: RecentCitation[] = [];
    for (const r of rows as any[]) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const ca: any = r.createdAt;
      mapped.push({
        id: r.id,
        snippet: r.snippet ?? null,
        entityId: r.entityId,
        // Use aeoCitations.isOwned (at-run snapshot from detect/mention) primary; LEFT JOIN comp.isOwned as fallback for current brand marking in CitationsHub
        isOwned: r.isOwned != null ? !!r.isOwned : !!r.compIsOwned,
        model: r.model || "unknown",
        createdAt: ca
          ? ca instanceof Date
            ? ca
            : new Date(typeof ca === "number" ? (ca > 1e10 ? ca : ca * 1000) : Number(ca))
          : null,
        prompt: r.prompt ?? null,
        label: (r.compName as string | null | undefined) ?? null,
        simulated: !!r.simulated,
        citationUrl: (r.citationUrl as string | null | undefined) ?? null,
      });
    }
    return mapped;
  } catch {
    return [];
  }
}

/* =========================
   AEO COMPETITORS (new entity table per task)
   listAeoCompetitors, getAeoCompetitor, getAeoCompetitorByEntity return real rows or []/null.
   The getBrandMentions/getTrackedEntities/fetchVisibilityData now LEFT JOIN/enrich name+icon when entityId matches (fallback slug).
   ========================= */

function normalizeAeoCompetitor(r: any): AeoCompetitor {
  const ca = r.createdAt;
  const ua = r.updatedAt;
  const aliasesRaw = r.aliases;
  let aliases: string[] = [];
  if (Array.isArray(aliasesRaw)) aliases = aliasesRaw;
  else if (typeof aliasesRaw === "string") {
    try {
      aliases = JSON.parse(aliasesRaw || "[]");
    } catch {
      aliases = [];
    }
  }
  return {
    id: String(r.id),
    orgId: String(r.orgId),
    entityId: String(r.entityId),
    name: String(r.name),
    aliases,
    website: r.website ?? null,
    faviconUrl: r.faviconUrl ?? null,
    isOwned: !!r.isOwned,
    matchCaseSensitive: !!r.matchCaseSensitive,
    createdAt: ca
      ? ca instanceof Date
        ? ca
        : new Date(typeof ca === "number" ? (ca > 1e10 ? ca : ca * 1000) : Number(ca))
      : null,
    updatedAt: ua
      ? ua instanceof Date
        ? ua
        : new Date(typeof ua === "number" ? (ua > 1e10 ? ua : ua * 1000) : Number(ua))
      : null,
  };
}

export async function listAeoCompetitors(ctx: AppContext): Promise<AeoCompetitor[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    const rows = await db
      .select()
      .from(schema.aeoCompetitors)
      .where(eq(schema.aeoCompetitors.orgId, orgId))
      // Owned first, then alpha by name
      .orderBy(desc(schema.aeoCompetitors.isOwned), asc(schema.aeoCompetitors.name));
    return (rows as any[]).map(normalizeAeoCompetitor);
  } catch {
    return [];
  }
}

export async function getAeoCompetitor(ctx: AppContext, id: string): Promise<AeoCompetitor | null> {
  if (!id) return null;
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    const [row] = await db
      .select()
      .from(schema.aeoCompetitors)
      .where(and(eq(schema.aeoCompetitors.orgId, orgId), eq(schema.aeoCompetitors.id, id)))
      .limit(1);
    return row ? normalizeAeoCompetitor(row) : null;
  } catch {
    return null;
  }
}

// Segment 4: KPI Cards — recreated/audited/verified/improved exactly per DASHBOARD_PLAN.md section 4.
// Scope: getDashboardKpis (and supporting), fetchDashboardOverview, page.tsx KPI grid (KpiCard+Sparkline map or 4-col EmptyState).
// STRICT RULES:
// - Return [] early (and only) when no runs (aeoVisibilityRuns count === 0 or no recentRuns). Triggers canonical EmptyState in page.
// - Real aggregations exclusively from aeo tables (via getOrgDb + orgId eq):
//   * active: count of active queries (aeoQueries.isActive)
//   * avgVis: mean + recent series of aeoVisibilityRuns.avgVisibility (for value + spark + delta)
//   * ownedCites: count(*) where aeoCitations.isOwned = true
//   * models: distinct count of model from aeoLlmResponses
// - Deltas + sparks computed strictly from aeo table data (consecutive runs for vis delta; vis series as shared spark proxy for momentum; descriptive state for others).
// - No DEMO_*, no hardcodes, no fabricated numbers. [] on zero runs or error.
// - 4 cards: Active Queries | Avg Vis | Owned Citations | Models (with value, delta, sparkline slot).
// - Canonical empty CTA handled in caller (page.tsx): "Add your first query → /monitor"
// - Called by fetchDashboardOverview (parallel bundle) and page grid render.
export async function getDashboardKpis(ctx: AppContext): Promise<DashboardKpi[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;

  try {
    // === STRICT: [] early when no runs (per task) — fetch recent first (saves a count roundtrip + used for data anyway)
    let recentRuns: RunAggRow[] = [];
    try {
      const rRaw = await db
        .select({
          avgVisibility: scoredRunVisibility(),
          completedAt: schema.aeoVisibilityRuns.completedAt,
        })
        .from(schema.aeoVisibilityRuns)
        .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
        .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
        .limit(10);
      recentRuns = rRaw as RunAggRow[];
    } catch {
      return [];
    }
    if (recentRuns.length === 0) {
      return [];
    }

    // === Real aggs for avgVis + series (sparks + deltas) strictly from runs table ===
    // reverse() so spark data flows oldest → newest (correct visual trend)
    const visSeries: number[] = recentRuns
      .filter((r) => r.avgVisibility != null)
      .slice()
      .reverse()
      .map((r) => Math.round(Number(r.avgVisibility)));
    const avgVis = visSeries.length
      ? Math.round(visSeries.reduce((s, v) => s + v, 0) / visSeries.length)
      : 0;
    const lastVisStr = `${avgVis}%`;

    // Delta: prior period = consecutive real runs (latest vs immediate prior)
    let visDelta: DashboardKpi["delta"] = { text: "stable", direction: "flat" as const };
    if (recentRuns.length >= 2) {
      const latestV = Math.round(recentRuns[0]?.avgVisibility ?? 0);
      const prevV = Math.round(recentRuns[1]?.avgVisibility ?? latestV);
      const diff = latestV - prevV;
      visDelta = {
        text: diff >= 0 ? `+${diff}%` : `${diff}%`,
        direction: diff > 0 ? "up" : diff < 0 ? "down" : "flat",
      };
    }

    // PERF: parallel the remaining aggs (active count, owned cites window, models distinct) — was serial N+1 counts.
    const _kpiOwnedSince = Math.floor((Date.now() - 30 * 86400000) / 1000);
    const [activeRes, citesRes, modelsRes] = await Promise.all([
      db
        .select({ count: count() })
        .from(schema.aeoQueries)
        .where(and(eq(schema.aeoQueries.orgId, orgId), eq(schema.aeoQueries.isActive, true)))
        .catch(() => [{} as any]),
      db
        .select({
          total: count(),
          owned: sql<number>`sum(case when ${schema.aeoCitations.isOwned} then 1 else 0 end)`.as(
            "owned",
          ),
        })
        .from(schema.aeoCitations)
        .where(
          and(
            scoredCitation(),
            eq(schema.aeoCitations.orgId, orgId),
            gte(schema.aeoCitations.createdAt, Math.floor((Date.now() - 30 * 86400000) / 1000)),
          ),
        )
        .catch(() => [{} as any]),
      db
        .select({ model: schema.aeoLlmResponses.model })
        .from(schema.aeoLlmResponses)
        .where(eq(schema.aeoLlmResponses.orgId, orgId))
        .groupBy(schema.aeoLlmResponses.model)
        .catch(() => []),
    ]);

    const activeQueries = ((activeRes as any)[0] as CountRow | undefined)?.count ?? 0;
    const cRow: any = (citesRes as any)[0] || {};
    const totalCitations = cRow.total ?? 0;
    const ownedCount = cRow.owned ?? 0;
    const modelsCovered = (modelsRes as any[]).length;

    // Deltas (vis = true prior-run delta; others real state labels derived from aggs)
    const activeDelta: DashboardKpi["delta"] = {
      text: `${activeQueries} active`,
      direction: activeQueries > 0 ? "up" : "flat",
    };
    const ownedDelta: DashboardKpi["delta"] = {
      text: totalCitations > 0 ? `${ownedCount}/${totalCitations}` : String(ownedCount),
      direction: ownedCount > 0 ? "up" : "flat",
    };
    const modelsDelta: DashboardKpi["delta"] = { text: "covered", direction: "flat" };

    // Sparks: strictly the real visSeries (shared momentum from aeo runs for all 4 cards). [] when no data.
    const realSpark = visSeries.length > 0 ? [...visSeries] : [];

    // Exactly 4 KPIs per plan §4
    return [
      {
        label: "Active Queries",
        value: String(activeQueries),
        delta: activeDelta,
        spark: realSpark,
      },
      { label: "Avg Vis", value: lastVisStr, delta: visDelta, spark: realSpark },
      { label: "Owned Citations", value: String(ownedCount), delta: ownedDelta, spark: realSpark },
      { label: "Models", value: String(modelsCovered), delta: modelsDelta, spark: realSpark },
    ];
  } catch {
    if (env.NODE_ENV !== "production") {
      console.warn("[aeo-queries] getDashboardKpis unexpected error (returning [])");
    }
    return [];
  }
}

// Re-exports to satisfy page imports if any
// DEMO reexports handled via import in consuming code to avoid duplicate export

// --- fetch* helpers used by the dashboard/report pages ---
// (DashboardKpi defined with getDashboardKpis above)

export async function fetchVisibilityData(ctx: AppContext) {
  // PERF: parallel core visibility fetches (was serial await chain; reduces wall time on cache miss).
  const [share, ranked, tracked, trendRaw] = await Promise.all([
    getVisibilityShare(ctx).catch(() => [] as any),
    getBrandMentions(ctx).catch(() => [] as any),
    getTrackedEntities(ctx).catch(() => [] as any),
    fetchActivityTrend(ctx, 12).catch(() => [] as any),
  ]);

  // Segment-10 Competitors (DASHBOARD_PLAN §10): real competitor list derived from !isOwned (or from data).
  const competitors = Array.isArray(ranked) ? ranked.filter((m: any) => !m.isOwned) : [];
  // Real trend from improved fetchActivityTrend (runs/citations); fallback lightweight from share
  let trend: Array<{ date: string; value: number; previous: number }> = Array.isArray(trendRaw)
    ? trendRaw
    : [];
  if (!trend || trend.length === 0) {
    const sArr = Array.isArray(share) ? share : [];
    trend = sArr.slice(-12).map((s: any) => {
      const vals = Object.keys(s)
        .filter((k) => k !== "date")
        .map((k) => Number(s[k]) || 0);
      const v = vals.reduce((a, b) => a + b, 0);
      return { date: s.date, value: v, previous: 0 }; // pure: 0 for previous when no real prior period data
    });
  }
  // Prefer real tracked entities derived from citations data (getTrackedEntities returns [] or real ids).
  // Derive entities from share keys if needed (real pivots from aeoCitations in getVisibilityShare).
  // Label derivation pure from aeoCompetitors or slug; DEMO_ENTITIES final cosmetic labels/colors ONLY in page callers when zero real entities — never data here.
  // Guard []: callers + ChartFrame.empty ensure charts never receive empty entities when data present.
  // Now carries faviconUrl when enriched from aeoCompetitors left join.
  let entities: Array<{ id: string; label: string; faviconUrl?: string | null }> = [];
  if (Array.isArray(tracked) && tracked.length > 0) {
    entities = tracked.map((t: any) => ({
      id: t.id,
      label: t.label,
      faviconUrl: t.faviconUrl ?? null,
    }));
  }
  if (entities.length === 0 && Array.isArray(share) && share.length > 0) {
    const sample = share[0] as Record<string, unknown>;
    const keys = Object.keys(sample).filter((k) => k !== "date");
    entities = keys.map((id) => ({
      id,
      label: String(id)
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase()),
      faviconUrl: null,
    }));
  }
  return { share, entities, ranked, competitors, trend };
}

/**
 * Daily brand mentions for the last `limit` days, honestly compared against the
 * SAME calendar day one window earlier. `previous` is null (not 0) for days that
 * precede the org's first recorded data, so young orgs see "no prior period"
 * instead of a fabricated always-up delta. Missing days inside the recorded
 * history are genuine zeros and are zero-filled.
 */
export async function fetchActivityTrend(
  ctx: AppContext,
  limit = 30,
): Promise<Array<{ date: string; value: number; previous: number | null }>> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    const days = Math.max(7, Math.min(90, Math.floor(limit) || 30));
    const nowSec = Math.floor(Date.now() / 1000);
    const priorStartSec = nowSec - 2 * days * 86400;

    // Primary source: citations (one row per detected brand mention).
    let rows: Array<{ date: string; mentions: number }> = (await db
      .select({
        date: sql<string>`strftime('%Y-%m-%d', ${schema.aeoCitations.createdAt}, 'unixepoch')`.as(
          "date",
        ),
        mentions: sql<number>`count(*)`.as("mentions"),
      })
      .from(schema.aeoCitations)
      .where(
        and(
          scoredCitation(),
          eq(schema.aeoCitations.orgId, orgId),
          gte(schema.aeoCitations.createdAt, priorStartSec),
        ),
      )
      .groupBy(sql`date`)) as any[];

    if (rows.length === 0) {
      // Fallback: same metric (mentions/day) counted from run responses when citation
      // detection hasn't produced rows — never a different metric under the same title.
      rows = (await db
        .select({
          date: sql<string>`strftime('%Y-%m-%d', ${schema.aeoVisibilityRuns.completedAt}, 'unixepoch')`.as(
            "date",
          ),
          mentions:
            sql<number>`coalesce(sum(case when ${schema.aeoLlmResponses.mention} then 1 else 0 end), 0)`.as(
              "mentions",
            ),
        })
        .from(schema.aeoVisibilityRuns)
        .leftJoin(
          schema.aeoLlmResponses,
          and(eq(schema.aeoLlmResponses.runId, schema.aeoVisibilityRuns.id), scoredResponse()),
        )
        .where(
          and(
            eq(schema.aeoVisibilityRuns.orgId, orgId),
            gte(schema.aeoVisibilityRuns.completedAt, priorStartSec),
          ),
        )
        .groupBy(sql`date`)) as any[];
    }

    if (rows.length === 0) return [];

    const byDate = new Map<string, number>();
    for (const r of rows) byDate.set(String(r.date), Number(r.mentions) || 0);
    const earliestData = [...byDate.keys()].sort()[0] ?? null;

    const fmtDay = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10);
    const out: Array<{ date: string; value: number; previous: number | null }> = [];
    for (let i = days - 1; i >= 0; i--) {
      const daySec = nowSec - i * 86400;
      const date = fmtDay(daySec);
      const prevDate = fmtDay(daySec - days * 86400);
      const previous =
        earliestData != null && prevDate >= earliestData ? (byDate.get(prevDate) ?? 0) : null;
      out.push({ date, value: byDate.get(date) ?? 0, previous });
    }
    return out;
  } catch {
    return [];
  }
}

/**
 * Segment 6 helper (exported for dashboard + /activity page): compute accurate period delta + latest value
 * from the real trend data produced by fetchActivityTrend (aeoCitations or runs).
 * Uses average of values vs average of previous-series for period-over-period delta (more accurate than single-bucket).
 * Returns shapes used by ChartFrame (value + delta). Pure, no side effects.
 */
export function computeTrendMeta(
  trend: Array<{ value: number | string; previous?: number | string | null }> | null | undefined,
): { value: string; delta: { text: string; direction: "up" | "down" | "flat" } } {
  if (!trend || trend.length === 0) {
    return { value: "—", delta: { text: "no data", direction: "flat" } };
  }
  const items = trend;
  const total = items.reduce((s, t) => s + (Number(t.value) || 0), 0);
  // Compare only day-pairs where a real prior-period value exists — previous:null means
  // the org has no recorded history for that day, and fabricating a 0 there would always
  // paint young orgs green.
  const paired = items.filter((t) => t.previous != null);
  if (paired.length === 0) {
    return { value: String(total), delta: { text: "no prior period", direction: "flat" } };
  }
  const pairedCurrent = paired.reduce((s, t) => s + (Number(t.value) || 0), 0);
  const prevTotal = paired.reduce((s, t) => s + (Number(t.previous) || 0), 0);
  const d = pairedCurrent - prevTotal;
  const text =
    prevTotal > 0
      ? `${d >= 0 ? "+" : ""}${Math.round((d / prevTotal) * 100)}% vs prior period`
      : `${d >= 0 ? "+" : ""}${d} vs prior period`;
  return {
    value: String(total),
    delta: {
      text,
      direction: (d > 0 ? "up" : d < 0 ? "down" : "flat") as "up" | "down" | "flat",
    },
  };
}

/**
 * CENTRAL BUNDLE per DASHBOARD_PLAN.md section 12 exactly:
 * fetchDashboardOverview uses parallel real aeo* ONLY (aeoQueries + aeoVisibilityRuns + aeoLlmResponses + aeoCitations).
 * Every sub fetch/get* is strict: returns [] or numeric 0/null when zero rows for the org.
 * Callers (dashboard page, subpages, components) exclusively decide on EmptyState / CTAs ("Add your first query → /monitor").
 * All types exported (including AeoDashboardOverview + per-segment).
 * NO demo data / injection inside queries layer (label formatting only; DEMO_* final fallback strictly in callers elsewhere).
 */
export async function fetchDashboardOverview(ctx: AppContext): Promise<AeoDashboardOverview> {
  // Cache check (production scale): short-TTL (Redis when configured, else in-mem) for dashboard aggregates.
  // Avoids repeated heavy multi-table aggs. Explicit bust on runs. See top of file.
  const cached = await getCached<AeoDashboardOverview>(ctx, "overview");
  if (cached) return cached;

  // Central bundler (PLAN §12/§16 + segment focus): parallel real fetches ONLY.
  // Includes getAeoProgress (real queryCount/runCount/citationCount per §3) + getMonitorOverview + getOwnedVsMissingStats for AeoGettingStarted props (prefer server, real counts + non-owned gating).
  // ROBUSTNESS: outer try ensures we ALWAYS return a safe empty shape (never throw to callers).
  // Every leaf already does .catch-safe []/0, this is last-resort for transient/unknown.
  try {
    const [
      kpis,
      visibility,
      activity,
      attention,
      recs,
      models,
      modelRuns,
      citations,
      entities,
      progress,
      ownedStats,
      monitorOverview,
    ] = await Promise.all([
      getDashboardKpis(ctx).catch(() => [] as any),
      fetchVisibilityData(ctx).catch(
        () => ({ share: [], entities: [], ranked: [], competitors: [], trend: [] }) as any,
      ),
      fetchActivity(ctx).catch(() => []),
      fetchAttention(ctx).catch(() => []),
      getActionRecommendations(ctx).catch(() => []),
      getModelsSummary(ctx).catch(() => []),
      getModelChartRuns(ctx).catch(() => []),
      listRecentCitations(ctx).catch(() => []),
      getTrackedEntities(ctx).catch(() => []),
      getAeoProgress(ctx).catch(
        () =>
          ({
            queryCount: 0,
            activeCount: 0,
            runCount: 0,
            citationCount: 0,
            responseCount: 0,
          }) as any,
      ),
      getOwnedVsMissingStats(ctx).catch(
        () =>
          ({
            ownedRate: 0,
            totalCitations: 0,
            missingProxy: 0,
            nonOwnedCount: 0,
            ownedCount: 0,
          }) as any,
      ),
      getMonitorOverview(ctx).catch(
        () =>
          ({
            totalQueries: 0,
            activeQueries: 0,
            recentRuns: 0,
            avgVisibility: null,
            lastRunAt: null,
            recentQueries: [],
          }) as any,
      ),
    ]);
    const result: AeoDashboardOverview = {
      kpis,
      visibility,
      activity,
      attention,
      recommendations: recs,
      models,
      modelRuns,
      recentCitations: citations,
      trackedEntities: entities,
      progress,
      ownedStats,
      monitorOverview,
    };
    await setCached(ctx, "overview", result);
    return result;
  } catch (err) {
    if (env.NODE_ENV !== "production") {
      console.warn(
        "[aeo-queries] fetchDashboardOverview failed (returning safe empty bundle)",
        err,
      );
    }
    // Safe empty shape: triggers canonical EmptyState + ChartFrame.empty everywhere. Actionable UX.
    return {
      kpis: [],
      visibility: { share: [], entities: [], ranked: [], competitors: [], trend: [] },
      activity: [],
      attention: [],
      recommendations: [],
      models: [],
      modelRuns: [],
      recentCitations: [],
      trackedEntities: [],
      progress: { queryCount: 0, activeCount: 0, runCount: 0, citationCount: 0, responseCount: 0 },
      ownedStats: {
        ownedRate: 0,
        totalCitations: 0,
        missingProxy: 0,
        nonOwnedCount: 0,
        ownedCount: 0,
      },
      monitorOverview: {
        totalQueries: 0,
        activeQueries: 0,
        recentRuns: 0,
        avgVisibility: null,
        lastRunAt: null,
        recentQueries: [],
      },
    } as AeoDashboardOverview;
  }
}

/** Full list for citations explorer / pages (centralized, no direct db allowed elsewhere).
 * Real aeoCitations rows (with isOwned from run detect + LEFT JOIN aeoCompetitors.isOwned).
 * Org scoped strictly. [] on zero or error. Feeds /citations page + CitationsHub via recent wrapper.
 */
export async function listCitations(
  ctx: AppContext,
  limit = 100,
  /** Optional URL-driven filters. Kept as an options object so the existing
   * positional callers (demo-data.ts) stay untouched. */
  filters: {
    model?: string | null;
    entityId?: string | null;
    queryId?: string | null;
    owned?: string | null;
    days?: number | null;
    domain?: string | null;
    q?: string | null;
    offset?: number | null;
  } = {},
) {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const pageLimit = Math.max(1, Math.min(200, Math.trunc(limit)));
  const offset = Math.max(0, Math.trunc(filters.offset ?? 0));
  const domainInput = filters.domain?.trim() ?? "";
  const domain = domainInput ? domainOf(domainInput) : "";
  const q = filters.q?.trim() ?? "";
  if (domainInput && !domain) return [];
  const scope = [eq(schema.aeoCitations.orgId, orgId)];
  if (filters.model) scope.push(eq(schema.aeoCitations.model, filters.model));
  if (filters.entityId) scope.push(eq(schema.aeoCitations.entityId, filters.entityId));
  if (filters.queryId) scope.push(eq(schema.aeoCitations.queryId, filters.queryId));
  if (filters.owned === "owned") scope.push(eq(schema.aeoCitations.isOwned, true));
  if (filters.owned === "competitor") scope.push(eq(schema.aeoCitations.isOwned, false));
  if (filters.days != null && filters.days > 0) {
    scope.push(
      gte(schema.aeoCitations.createdAt, Math.floor(Date.now() / 1000) - filters.days * 86400),
    );
  }
  if (domain) {
    scope.push(
      sql`lower(coalesce(${schema.aeoCitations.citationUrl}, '')) like ${`%${domain.toLowerCase()}%`}`,
    );
  }
  if (q.length >= 2) {
    const needle = `%${q.toLowerCase()}%`;
    const search = or(
      sql`lower(coalesce(${schema.aeoCitations.snippet}, ${schema.aeoLlmResponses.responseText}, '')) like ${needle}`,
      sql`lower(coalesce(${schema.aeoVisibilityRuns.prompt}, '')) like ${needle}`,
    );
    if (search) scope.push(search);
  }
  try {
    const rows = await db
      .select({
        id: schema.aeoCitations.id,
        citationUrl: schema.aeoCitations.citationUrl,
        snippet:
          sql<string>`coalesce(${schema.aeoCitations.snippet}, substr(${schema.aeoLlmResponses.responseText},1,280))`.as(
            "snippet",
          ),
        entityId: schema.aeoCitations.entityId,
        isOwned: schema.aeoCitations.isOwned,
        model: schema.aeoCitations.model,
        createdAt: schema.aeoCitations.createdAt,
        prompt: schema.aeoVisibilityRuns.prompt,
        compName: schema.aeoCompetitors.name,
        // Citations hub/page: aeoCitations + isOwned via LEFT JOIN (primary snapshot + comp enrichment)
        compIsOwned: schema.aeoCompetitors.isOwned,
      })
      .from(schema.aeoCitations)
      .leftJoin(
        schema.aeoLlmResponses,
        and(
          eq(schema.aeoLlmResponses.orgId, orgId),
          eq(schema.aeoLlmResponses.runId, schema.aeoCitations.runId),
          eq(schema.aeoLlmResponses.model, schema.aeoCitations.model),
        ),
      )
      .leftJoin(
        schema.aeoVisibilityRuns,
        and(
          eq(schema.aeoVisibilityRuns.orgId, orgId),
          eq(schema.aeoVisibilityRuns.id, schema.aeoCitations.runId),
        ),
      )
      .leftJoin(
        schema.aeoCompetitors,
        and(
          eq(schema.aeoCompetitors.orgId, schema.aeoCitations.orgId),
          eq(schema.aeoCompetitors.entityId, schema.aeoCitations.entityId),
        ),
      )
      .where(and(...scope))
      .orderBy(desc(schema.aeoCitations.createdAt))
      // Domain matching needs a broad SQL prefilter and an exact host check
      // below. Fetch through the requested page plus a bounded buffer, then
      // apply the exact-host offset after false positives such as notacme.com
      // have been removed. Other filters use a plain SQL OFFSET.
      .limit(domain ? offset + pageLimit * 3 : pageLimit)
      .offset(domain ? 0 : offset);
    const seen = new Set<string>();
    const deduped: any[] = [];
    for (const r of rows as any[]) {
      if (!seen.has(r.id)) {
        seen.add(r.id);
        deduped.push(r);
      }
    }
    const matches = domain
      ? deduped.filter((r: any) => domainOf(String(r.citationUrl ?? "")) === domain)
      : deduped;
    const page = matches.slice(domain ? offset : 0, (domain ? offset : 0) + pageLimit);
    return page.map((r: any) => ({
      id: r.id,
      snippet: r.snippet ?? null,
      entityId: r.entityId,
      // aeoCitations.isOwned (from run detect) + LEFT JOIN aeoCompetitors.isOwned
      isOwned: r.isOwned != null ? !!r.isOwned : !!r.compIsOwned,
      model: r.model,
      createdAt: r.createdAt
        ? r.createdAt instanceof Date
          ? r.createdAt
          : new Date(
              typeof r.createdAt === "number"
                ? r.createdAt > 1e10
                  ? r.createdAt
                  : r.createdAt * 1000
                : Number(r.createdAt),
            )
        : null,
      prompt: r.prompt ?? null,
      label: (r.compName as string | null | undefined) ?? null,
      citationUrl: (r.citationUrl as string | null | undefined) ?? null,
    }));
  } catch {
    return [];
  }
}

// Full types + demo-documented fallbacks complete for §15 (all DEMO_* + exported query types used by dashboard/AEO).
// See shared/lib/demo-data.ts for fixture docs and queries fallbacks.

/**
 * Data-quality signal for honest labeling of simulated data (see aeoLlmResponses.simulated).
 * - hasProviderKey: whether ANY LLM key is available right now (org BYOK or env fallback) —
 *   mirrors the hasAnyKey gate in monitor-core.getAeoLlmResponse, so it predicts whether the
 *   NEXT run will be real or simulated.
 * - simulatedResponses/totalResponses: how much of the org's stored history is simulator output.
 */
export type DataQuality = {
  hasProviderKey: boolean;
  totalResponses: number;
  simulatedResponses: number;
};

export async function getDataQuality(ctx: AppContext): Promise<DataQuality> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    const [cfg, agg] = await Promise.all([
      getAeoAiConfig(ctx),
      db
        .select({
          total: count(),
          simulated:
            sql<number>`sum(case when ${schema.aeoLlmResponses.simulated} then 1 else 0 end)`.as(
              "simulated",
            ),
        })
        .from(schema.aeoLlmResponses)
        .where(eq(schema.aeoLlmResponses.orgId, orgId))
        .catch(() => [{ total: 0, simulated: 0 }]),
    ]);
    const hasProviderKey = !!(
      cfg?.openrouterKey ||
      cfg?.openaiKey ||
      cfg?.anthropicKey ||
      cfg?.geminiKey ||
      cfg?.perplexityKey ||
      cfg?.xaiKey ||
      env.OPENROUTER_API_KEY ||
      env.OPENAI_API_KEY ||
      env.ANTHROPIC_API_KEY ||
      env.GEMINI_API_KEY ||
      env.PERPLEXITY_API_KEY ||
      env.XAI_API_KEY
    );
    const row: any = (agg as any[])[0] ?? {};
    return {
      hasProviderKey,
      totalResponses: Number(row.total ?? 0),
      simulatedResponses: Number(row.simulated ?? 0),
    };
  } catch {
    // Fail toward honesty: unknown state is labeled as sample data rather than passed off as real.
    return { hasProviderKey: false, totalResponses: 0, simulatedResponses: 0 };
  }
}

/**
 * One canonical windowed read for the dashboard: every number on the page comes from
 * this snapshot so no two widgets can disagree about the same metric. Current window is
 * the last `days` calendar days; every `prev*` field compares the equal-length window
 * immediately before it and is null (never 0) when that window has no rows at all.
 */
export type DashboardSnapshot = {
  days: number;
  runs: {
    count: number;
    avgVisibility: number | null;
    prevAvgVisibility: number | null;
    /** Daily avg visibility %, oldest → newest, zero-filled inside the window. */
    dailyVisibility: number[];
  };
  citations: {
    total: number;
    owned: number;
    /** Owned share % of all brand mentions in the window (null when no mentions). */
    ownedShare: number | null;
    prevTotal: number | null;
    prevOwned: number | null;
    prevOwnedShare: number | null;
    /** Daily owned mention counts, oldest → newest, zero-filled. */
    dailyOwned: number[];
  };
  entities: Array<{
    entityId: string;
    label: string;
    isOwned: boolean;
    faviconUrl: string | null;
    mentions: number;
    /** Share % of window mentions. */
    share: number;
    prevMentions: number | null;
  }>;
  models: Array<{
    model: string;
    responses: number;
    mentions: number;
    /** Mention rate % in window. */
    rate: number;
    prevRate: number | null;
  }>;
  /** Responses in the current window that came from the simulator. */
  simulatedInWindow: number;
};

export async function getDashboardSnapshot(ctx: AppContext, days = 30): Promise<DashboardSnapshot> {
  const d = [7, 30, 90].includes(days) ? days : 30;
  const cached = await getCached<DashboardSnapshot>(ctx, `snapshot:${d}`);
  if (cached) return cached;

  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const nowSec = Math.floor(Date.now() / 1000);
  const sinceSec = nowSec - d * 86400;
  const priorSinceSec = nowSec - 2 * d * 86400;

  const empty: DashboardSnapshot = {
    days: d,
    runs: { count: 0, avgVisibility: null, prevAvgVisibility: null, dailyVisibility: [] },
    citations: {
      total: 0,
      owned: 0,
      ownedShare: null,
      prevTotal: null,
      prevOwned: null,
      prevOwnedShare: null,
      dailyOwned: [],
    },
    entities: [],
    models: [],
    simulatedInWindow: 0,
  };

  try {
    const runsCurrentWhere = and(
      eq(schema.aeoVisibilityRuns.orgId, orgId),
      gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
    );
    const runsPrevWhere = and(
      eq(schema.aeoVisibilityRuns.orgId, orgId),
      gte(schema.aeoVisibilityRuns.completedAt, priorSinceSec),
      sql`${schema.aeoVisibilityRuns.completedAt} < ${sinceSec}`,
    );

    const [runDays, runPrev, citeDays, citePrev, entCur, entPrev, modelCur, modelPrev, simAgg] =
      await Promise.all([
        db
          .select({
            date: sql<string>`strftime('%Y-%m-%d', ${schema.aeoVisibilityRuns.completedAt}, 'unixepoch')`.as(
              "date",
            ),
            runs: count(),
            visibility: sql<number>`round(avg(${scoredRunVisibility()}))`.as("visibility"),
          })
          .from(schema.aeoVisibilityRuns)
          .where(runsCurrentWhere)
          .groupBy(sql`date`),
        db
          .select({
            runs: count(),
            visibility: sql<number>`round(avg(${scoredRunVisibility()}))`.as("visibility"),
          })
          .from(schema.aeoVisibilityRuns)
          .where(runsPrevWhere),
        db
          .select({
            date: sql<string>`strftime('%Y-%m-%d', ${schema.aeoCitations.createdAt}, 'unixepoch')`.as(
              "date",
            ),
            total: count(),
            owned: sql<number>`sum(case when ${schema.aeoCitations.isOwned} then 1 else 0 end)`.as(
              "owned",
            ),
          })
          .from(schema.aeoCitations)
          .where(
            and(
              eq(schema.aeoCitations.orgId, orgId),
              gte(schema.aeoCitations.createdAt, sinceSec),
              scoredCitation(),
            ),
          )
          .groupBy(sql`date`),
        db
          .select({
            total: count(),
            owned: sql<number>`sum(case when ${schema.aeoCitations.isOwned} then 1 else 0 end)`.as(
              "owned",
            ),
          })
          .from(schema.aeoCitations)
          .where(
            and(
              scoredCitation(),
              eq(schema.aeoCitations.orgId, orgId),
              gte(schema.aeoCitations.createdAt, priorSinceSec),
              sql`${schema.aeoCitations.createdAt} < ${sinceSec}`,
            ),
          ),
        db
          .select({
            entityId: schema.aeoCitations.entityId,
            mentions: count(),
            owned: sql<number>`sum(case when ${schema.aeoCitations.isOwned} then 1 else 0 end)`.as(
              "owned",
            ),
            compName: schema.aeoCompetitors.name,
            compFavicon: schema.aeoCompetitors.faviconUrl,
          })
          .from(schema.aeoCitations)
          .leftJoin(
            schema.aeoCompetitors,
            and(
              eq(schema.aeoCompetitors.orgId, schema.aeoCitations.orgId),
              eq(schema.aeoCompetitors.entityId, schema.aeoCitations.entityId),
            ),
          )
          .where(
            and(
              eq(schema.aeoCitations.orgId, orgId),
              gte(schema.aeoCitations.createdAt, sinceSec),
              scoredCitation(),
            ),
          )
          .groupBy(
            schema.aeoCitations.entityId,
            schema.aeoCompetitors.name,
            schema.aeoCompetitors.faviconUrl,
          ),
        db
          .select({
            entityId: schema.aeoCitations.entityId,
            mentions: count(),
          })
          .from(schema.aeoCitations)
          .where(
            and(
              scoredCitation(),
              eq(schema.aeoCitations.orgId, orgId),
              gte(schema.aeoCitations.createdAt, priorSinceSec),
              sql`${schema.aeoCitations.createdAt} < ${sinceSec}`,
            ),
          )
          .groupBy(schema.aeoCitations.entityId),
        db
          .select({
            model: schema.aeoLlmResponses.model,
            responses: count(),
            mentions:
              sql<number>`sum(case when ${schema.aeoLlmResponses.mention} then 1 else 0 end)`.as(
                "mentions",
              ),
          })
          .from(schema.aeoLlmResponses)
          .innerJoin(
            schema.aeoVisibilityRuns,
            eq(schema.aeoVisibilityRuns.id, schema.aeoLlmResponses.runId),
          )
          .where(and(eq(schema.aeoLlmResponses.orgId, orgId), runsCurrentWhere, scoredResponse()))
          .groupBy(schema.aeoLlmResponses.model),
        db
          .select({
            model: schema.aeoLlmResponses.model,
            responses: count(),
            mentions:
              sql<number>`sum(case when ${schema.aeoLlmResponses.mention} then 1 else 0 end)`.as(
                "mentions",
              ),
          })
          .from(schema.aeoLlmResponses)
          .innerJoin(
            schema.aeoVisibilityRuns,
            eq(schema.aeoVisibilityRuns.id, schema.aeoLlmResponses.runId),
          )
          .where(and(eq(schema.aeoLlmResponses.orgId, orgId), runsPrevWhere, scoredResponse()))
          .groupBy(schema.aeoLlmResponses.model),
        db
          .select({
            simulated:
              sql<number>`sum(case when ${schema.aeoLlmResponses.simulated} then 1 else 0 end)`.as(
                "simulated",
              ),
          })
          .from(schema.aeoLlmResponses)
          .innerJoin(
            schema.aeoVisibilityRuns,
            eq(schema.aeoVisibilityRuns.id, schema.aeoLlmResponses.runId),
          )
          .where(and(eq(schema.aeoLlmResponses.orgId, orgId), runsCurrentWhere)),
      ]);

    // Zero-filled daily arrays, oldest → newest across the full window
    const fmtDay = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10);
    const runByDate = new Map(
      (runDays as any[]).map((r) => [String(r.date), Number(r.visibility) || 0]),
    );
    const citeByDate = new Map(
      (citeDays as any[]).map((c) => [String(c.date), Number(c.owned) || 0]),
    );
    const dailyVisibility: number[] = [];
    const dailyOwned: number[] = [];
    for (let i = d - 1; i >= 0; i--) {
      const date = fmtDay(nowSec - i * 86400);
      dailyVisibility.push(runByDate.get(date) ?? 0);
      dailyOwned.push(citeByDate.get(date) ?? 0);
    }

    const runCount = (runDays as any[]).reduce((s, r) => s + (Number(r.runs) || 0), 0);
    // Days with no real answers (visibility null) don't drag the average to 0.
    const runDayRows = (runDays as any[]).filter((r) => r.visibility != null);
    const scoredRunCount = runDayRows.reduce((s, r) => s + (Number(r.runs) || 0), 0);
    const weightedVis = runDayRows.reduce(
      (s, r) => s + (Number(r.visibility) || 0) * (Number(r.runs) || 0),
      0,
    );
    const prevRunCount = Number((runPrev as any[])[0]?.runs ?? 0);

    const citeTotal = (citeDays as any[]).reduce((s, c) => s + (Number(c.total) || 0), 0);
    const citeOwned = (citeDays as any[]).reduce((s, c) => s + (Number(c.owned) || 0), 0);
    const prevRow: any = (citePrev as any[])[0] ?? {};
    const prevTotal = Number(prevRow.total ?? 0);
    const prevOwned = Number(prevRow.owned ?? 0);

    const prevEntMap = new Map(
      (entPrev as any[]).map((e) => [String(e.entityId), Number(e.mentions) || 0]),
    );
    const toLabel = (eid: string) =>
      String(eid)
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase());
    const entities = (entCur as any[])
      .map((e) => {
        const mentions = Number(e.mentions) || 0;
        return {
          entityId: String(e.entityId),
          label: (e.compName as string | null) || toLabel(String(e.entityId)),
          isOwned: (Number(e.owned) || 0) > 0,
          faviconUrl: (e.compFavicon ?? null) as string | null,
          mentions,
          share: citeTotal > 0 ? Math.round((mentions / citeTotal) * 100) : 0,
          prevMentions: prevTotal > 0 ? (prevEntMap.get(String(e.entityId)) ?? 0) : null,
        };
      })
      .sort((a, b) => b.mentions - a.mentions);

    const prevModelMap = new Map(
      (modelPrev as any[]).map((m) => {
        const responses = Number(m.responses) || 0;
        const mentions = Number(m.mentions) || 0;
        return [String(m.model), responses > 0 ? Math.round((mentions / responses) * 100) : null];
      }),
    );
    const models = (modelCur as any[])
      .map((m) => {
        const responses = Number(m.responses) || 0;
        const mentions = Number(m.mentions) || 0;
        return {
          model: String(m.model),
          responses,
          mentions,
          rate: responses > 0 ? Math.round((mentions / responses) * 100) : 0,
          prevRate: prevModelMap.get(String(m.model)) ?? null,
        };
      })
      .sort((a, b) => b.rate - a.rate);

    const snapshot: DashboardSnapshot = {
      days: d,
      runs: {
        count: runCount,
        avgVisibility: scoredRunCount > 0 ? Math.round(weightedVis / scoredRunCount) : null,
        prevAvgVisibility: prevRunCount > 0 ? Number((runPrev as any[])[0]?.visibility ?? 0) : null,
        dailyVisibility,
      },
      citations: {
        total: citeTotal,
        owned: citeOwned,
        ownedShare: citeTotal > 0 ? Math.round((citeOwned / citeTotal) * 100) : null,
        prevTotal: prevTotal > 0 ? prevTotal : null,
        prevOwned: prevTotal > 0 ? prevOwned : null,
        prevOwnedShare: prevTotal > 0 ? Math.round((prevOwned / prevTotal) * 100) : null,
        dailyOwned,
      },
      entities,
      models,
      simulatedInWindow: Number((simAgg as any[])[0]?.simulated ?? 0),
    };
    await setCached(ctx, `snapshot:${d}`, snapshot);
    return snapshot;
  } catch (err) {
    if (env.NODE_ENV !== "production") {
      console.warn("[aeo-queries] getDashboardSnapshot error (returning empty)", err);
    }
    return empty;
  }
}

/**
 * Per-query performance rows for the dashboard "Top queries" table: windowed runs,
 * visibility, citations, and a daily visibility sparkline, each linking to the query
 * detail page. Queries with no runs in the window still appear (honest "no runs" /
 * "never run" rows) after the active performers.
 */
export type QueryLeaderboardRow = {
  id: string;
  prompt: string;
  isActive: boolean;
  runs: number;
  avgVisibility: number | null;
  ownedCitations: number;
  totalCitations: number;
  /** All-time last run (null = never run). */
  lastRunAt: number | null;
  /** Daily avg visibility % inside the window, oldest → newest (empty when no runs). */
  spark: number[];
};

export async function getQueryLeaderboard(
  ctx: AppContext,
  days = 30,
  limit = 6,
): Promise<{ rows: QueryLeaderboardRow[]; totalQueries: number }> {
  const d = [7, 30, 90].includes(days) ? days : 30;
  const cached = await getCached<{ rows: QueryLeaderboardRow[]; totalQueries: number }>(
    ctx,
    `leaderboard:${d}`,
  );
  if (cached) return cached;

  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const nowSec = Math.floor(Date.now() / 1000);
  const sinceSec = nowSec - d * 86400;

  try {
    const [queries, runAgg, runDaily, citeAgg, lastRuns] = await Promise.all([
      db
        .select({
          id: schema.aeoQueries.id,
          prompt: schema.aeoQueries.prompt,
          isActive: schema.aeoQueries.isActive,
        })
        .from(schema.aeoQueries)
        .where(eq(schema.aeoQueries.orgId, orgId)),
      db
        .select({
          queryId: schema.aeoVisibilityRuns.queryId,
          runs: count(),
          visibility: sql<number>`round(avg(${scoredRunVisibility()}))`.as("visibility"),
        })
        .from(schema.aeoVisibilityRuns)
        .where(
          and(
            eq(schema.aeoVisibilityRuns.orgId, orgId),
            gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
          ),
        )
        .groupBy(schema.aeoVisibilityRuns.queryId),
      db
        .select({
          queryId: schema.aeoVisibilityRuns.queryId,
          date: sql<string>`strftime('%Y-%m-%d', ${schema.aeoVisibilityRuns.completedAt}, 'unixepoch')`.as(
            "date",
          ),
          visibility: sql<number>`round(avg(${scoredRunVisibility()}))`.as("visibility"),
        })
        .from(schema.aeoVisibilityRuns)
        .where(
          and(
            eq(schema.aeoVisibilityRuns.orgId, orgId),
            gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
          ),
        )
        .groupBy(schema.aeoVisibilityRuns.queryId, sql`date`),
      db
        .select({
          queryId: schema.aeoCitations.queryId,
          total: count(),
          owned: sql<number>`sum(case when ${schema.aeoCitations.isOwned} then 1 else 0 end)`.as(
            "owned",
          ),
        })
        .from(schema.aeoCitations)
        .where(
          and(
            eq(schema.aeoCitations.orgId, orgId),
            gte(schema.aeoCitations.createdAt, sinceSec),
            scoredCitation(),
          ),
        )
        .groupBy(schema.aeoCitations.queryId),
      db
        .select({
          queryId: schema.aeoVisibilityRuns.queryId,
          lastRunAt: sql<number>`max(${schema.aeoVisibilityRuns.completedAt})`.as("lastRunAt"),
        })
        .from(schema.aeoVisibilityRuns)
        .where(eq(schema.aeoVisibilityRuns.orgId, orgId))
        .groupBy(schema.aeoVisibilityRuns.queryId),
    ]);

    const runMap = new Map(
      (runAgg as any[]).map((r) => [
        String(r.queryId),
        {
          runs: Number(r.runs) || 0,
          visibility: r.visibility == null ? null : Number(r.visibility),
        },
      ]),
    );
    const citeMap = new Map(
      (citeAgg as any[]).map((c) => [
        String(c.queryId),
        { total: Number(c.total) || 0, owned: Number(c.owned) || 0 },
      ]),
    );
    const lastMap = new Map(
      (lastRuns as any[]).map((r) => [String(r.queryId), Number(r.lastRunAt) || null]),
    );
    const sparkMap = new Map<string, Map<string, number>>();
    for (const r of runDaily as any[]) {
      const qid = String(r.queryId);
      if (!sparkMap.has(qid)) sparkMap.set(qid, new Map());
      sparkMap.get(qid)!.set(String(r.date), Number(r.visibility) || 0);
    }
    const fmtDay = (sec: number) => new Date(sec * 1000).toISOString().slice(0, 10);

    const rows: QueryLeaderboardRow[] = (queries as any[]).map((q) => {
      const run = runMap.get(String(q.id));
      const cite = citeMap.get(String(q.id));
      const daily = sparkMap.get(String(q.id));
      let spark: number[] = [];
      if (daily && daily.size > 0) {
        spark = [];
        for (let i = d - 1; i >= 0; i--) {
          spark.push(daily.get(fmtDay(nowSec - i * 86400)) ?? 0);
        }
      }
      return {
        id: String(q.id),
        prompt: String(q.prompt),
        isActive: !!q.isActive,
        runs: run?.runs ?? 0,
        avgVisibility: run ? run.visibility : null,
        ownedCitations: cite?.owned ?? 0,
        totalCitations: cite?.total ?? 0,
        lastRunAt: lastMap.get(String(q.id)) ?? null,
        spark,
      };
    });

    rows.sort((a, b) => b.runs - a.runs || (b.avgVisibility ?? -1) - (a.avgVisibility ?? -1));
    const result = {
      rows: rows.slice(0, Math.max(1, limit)),
      totalQueries: (queries as any[]).length,
    };
    await setCached(ctx, `leaderboard:${d}`, result);
    return result;
  } catch (err) {
    if (env.NODE_ENV !== "production") {
      console.warn("[aeo-queries] getQueryLeaderboard error (returning empty)", err);
    }
    return { rows: [], totalQueries: 0 };
  }
}

// Internal helpers retained: used by other queries in this module.

export async function getTrackedEntities(ctx: AppContext): Promise<TrackedEntity[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    // LEFT JOIN aeoCompetitors to enrich label (name) + faviconUrl for observed citation entityIds.
    // Fallback to current slug logic when no matching competitor row.
    const rows = await db
      .select({
        entityId: schema.aeoCitations.entityId,
        compName: schema.aeoCompetitors.name,
        compFavicon: schema.aeoCompetitors.faviconUrl,
      })
      .from(schema.aeoCitations)
      .leftJoin(
        schema.aeoCompetitors,
        and(
          eq(schema.aeoCompetitors.orgId, schema.aeoCitations.orgId),
          eq(schema.aeoCompetitors.entityId, schema.aeoCitations.entityId),
        ),
      )
      .where(eq(schema.aeoCitations.orgId, orgId))
      .groupBy(
        schema.aeoCitations.entityId,
        schema.aeoCompetitors.name,
        schema.aeoCompetitors.faviconUrl,
      )
      .limit(12);
    if (rows.length === 0) {
      return []; // real only (aeoCitations pivot); label derivation only for found real entities (callers derive from tracked/share keys; DEMO strictly external gallery)
    }
    return (
      rows as Array<{ entityId: string; compName?: string | null; compFavicon?: string | null }>
    )
      .map((r) => {
        const label =
          (r.compName as string | null | undefined) ||
          String(r.entityId)
            .replace(/[-_]/g, " ")
            .replace(/\b\w/g, (c: string) => c.toUpperCase());
        return {
          id: r.entityId,
          label,
          faviconUrl: (r.compFavicon ?? null) as string | null,
        };
      })
      .sort((a, b) => a.label.localeCompare(b.label));
  } catch {
    return []; // real only on error too; no DEMO inside queries (final cosmetic only external)
  }
}

export async function fetchActivity(ctx: AppContext, limit = 6) {
  // Segment 6 wrapper: delegates to getAeoActivity (real aeo* → [] on zero). Used by fetchDashboardOverview.
  const items = await getAeoActivity(ctx);
  return items.slice(0, limit);
}

export async function fetchAttention(ctx: AppContext) {
  // Segment 6 wrapper: delegates to getAeoAttention (real derived spikes → [] or items).
  return getAeoAttention(ctx);
}
