import "server-only";

import { and, count, desc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { extractUrls, hostOf } from "@/features/aeo/lib/citation-urls";
import { entityTermsOf, mentionStats, type EntityTerms } from "@/features/aeo/lib/mention-context";
import {
  scoredCitation,
  scoredResponse,
  scoredRunVisibility,
} from "@/features/aeo/lib/scored-answers";
import * as schema from "@/lib/db/schema";
import type { AppContext } from "@/lib/tenancy/context";
import { getOrgDb } from "@/lib/tenancy/db";

/**
 * Analytics for the drill-down report pages (Visibility / Activity).
 *
 * These pages used to be thinner than the overview that links to them — two
 * charts against a schema that already stored model, topic, prompt, URL and
 * competitor dimensions. Everything here reads columns that were already being
 * written and simply had no reader.
 *
 * Windowing contract: `days` is clamped exactly like getDashboardSnapshot so a
 * figure on Visibility always reconciles with the same figure on the dashboard.
 */

/** Same clamp as getDashboardSnapshot — cross-page numbers must agree. */
export function clampWindowDays(days: number): number {
  return [7, 30, 90].includes(days) ? days : 30;
}

/** "acme-corp" → "Acme Corp", for entities with no competitor row to name them. */
export function humanizeEntityId(entityId: string): string {
  return String(entityId)
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Hostname without "www.", or "" when the value isn't a usable URL. */
export function domainOf(url: string): string {
  try {
    const u = new URL(url.startsWith("http") ? url : `https://${url}`);
    return u.hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

export interface AnalyticsQueryFilters {
  model?: string | null;
  entityId?: string | null;
  topic?: string | null;
  queryId?: string | null;
  /** "owned" | "competitor"; anything else applies no ownership filter. */
  owned?: string | null;
}

export type VisibilityFacets = {
  models: string[];
  topics: string[];
  entities: Array<{ entityId: string; label: string; isOwned: boolean }>;
};

/**
 * Build the shared WHERE terms for a citation-backed report.
 *
 * Every report on the page must apply the SAME filter set, or the filter chips
 * lie: the URL says "Topic: Pricing" while half the page still shows
 * everything. Topic isn't a column on aeoCitations, so it resolves through the
 * queries that carry it.
 *
 * Returns null when a filter matches nothing at all (e.g. a topic with no
 * queries) — callers should render an empty result rather than an unfiltered
 * one, which is the failure mode that makes a filter look broken.
 */
async function citationScope(ctx: AppContext, filters: AnalyticsQueryFilters) {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const scope = [eq(schema.aeoCitations.orgId, orgId), scoredCitation()];

  if (filters.model) scope.push(eq(schema.aeoCitations.model, filters.model));
  if (filters.entityId) scope.push(eq(schema.aeoCitations.entityId, filters.entityId));
  if (filters.owned === "owned") scope.push(eq(schema.aeoCitations.isOwned, true));
  if (filters.owned === "competitor") scope.push(eq(schema.aeoCitations.isOwned, false));

  if (filters.queryId) {
    scope.push(eq(schema.aeoCitations.queryId, filters.queryId));
  } else if (filters.topic) {
    const rows = await db
      .select({ id: schema.aeoQueries.id })
      .from(schema.aeoQueries)
      .where(and(eq(schema.aeoQueries.orgId, orgId), eq(schema.aeoQueries.topic, filters.topic)));
    const ids = (rows as Array<{ id: string }>).map((r) => String(r.id));
    if (ids.length === 0) return null;
    scope.push(inArray(schema.aeoCitations.queryId, ids));
  }

  return scope;
}

/**
 * Distinct values for the report filter controls, sourced from rows that
 * actually exist — the dropdowns can never offer a filter that yields nothing.
 */
export async function getVisibilityFacets(ctx: AppContext): Promise<VisibilityFacets> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  try {
    const [models, topics, entities] = await Promise.all([
      db
        .selectDistinct({ model: schema.aeoCitations.model })
        .from(schema.aeoCitations)
        .where(eq(schema.aeoCitations.orgId, orgId)),
      db
        .selectDistinct({ topic: schema.aeoQueries.topic })
        .from(schema.aeoQueries)
        .where(and(eq(schema.aeoQueries.orgId, orgId), isNotNull(schema.aeoQueries.topic))),
      db
        .selectDistinct({
          entityId: schema.aeoCitations.entityId,
          isOwned: schema.aeoCitations.isOwned,
          name: schema.aeoCompetitors.name,
        })
        .from(schema.aeoCitations)
        .leftJoin(
          schema.aeoCompetitors,
          and(
            eq(schema.aeoCompetitors.orgId, schema.aeoCitations.orgId),
            eq(schema.aeoCompetitors.entityId, schema.aeoCitations.entityId),
          ),
        )
        .where(eq(schema.aeoCitations.orgId, orgId)),
    ]);

    const seen = new Map<string, { entityId: string; label: string; isOwned: boolean }>();
    for (const e of entities as Array<Record<string, unknown>>) {
      const id = String(e.entityId);
      if (!seen.has(id)) {
        seen.set(id, {
          entityId: id,
          label: (e.name as string | null) ?? humanizeEntityId(id),
          isOwned: !!e.isOwned,
        });
      }
    }
    return {
      models: (models as Array<{ model: string }>)
        .map((m) => String(m.model))
        .filter(Boolean)
        .sort(),
      topics: (topics as Array<{ topic: string }>)
        .map((t) => String(t.topic))
        .filter(Boolean)
        .sort(),
      entities: Array.from(seen.values()).sort(
        (a, b) => Number(b.isOwned) - Number(a.isOwned) || a.label.localeCompare(b.label),
      ),
    };
  } catch {
    return { models: [], topics: [], entities: [] };
  }
}

export type TopicRow = {
  topic: string;
  queries: number;
  runs: number;
  avgVisibility: number | null;
  ownedCitations: number;
  totalCitations: number;
  /** Owned share of brand mentions on this topic, % (null when none). */
  ownedShare: number | null;
};

/**
 * Per-topic rollup — the grouping a CMO actually thinks in ("how do we do on
 * pricing questions?"). aeoQueries.topic was written on every query and read
 * by nothing.
 */
export async function getTopicBreakdown(ctx: AppContext, days = 30): Promise<TopicRow[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const d = clampWindowDays(days);
  const sinceSec = Math.floor(Date.now() / 1000) - d * 86400;
  try {
    const [queries, runRows, citeRows] = await Promise.all([
      db
        .select({ id: schema.aeoQueries.id, topic: schema.aeoQueries.topic })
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
    ]);

    const runByQuery = new Map<string, { runs: number; visibility: number }>();
    for (const r of runRows as Array<Record<string, unknown>>) {
      runByQuery.set(String(r.queryId), {
        runs: Number(r.runs || 0),
        visibility: Number(r.visibility || 0),
      });
    }
    const citeByQuery = new Map<string, { total: number; owned: number }>();
    for (const c of citeRows as Array<Record<string, unknown>>) {
      if (c.queryId == null) continue;
      citeByQuery.set(String(c.queryId), {
        total: Number(c.total || 0),
        owned: Number(c.owned || 0),
      });
    }

    type Acc = TopicRow & { visSum: number; visRuns: number };
    const byTopic = new Map<string, Acc>();
    for (const q of queries as Array<Record<string, unknown>>) {
      const topic = (q.topic as string | null)?.trim() || "Untagged";
      const run = runByQuery.get(String(q.id));
      const cite = citeByQuery.get(String(q.id));
      const entry: Acc = byTopic.get(topic) ?? {
        topic,
        queries: 0,
        runs: 0,
        avgVisibility: null,
        ownedCitations: 0,
        totalCitations: 0,
        ownedShare: null,
        visSum: 0,
        visRuns: 0,
      };
      entry.queries += 1;
      entry.runs += run?.runs ?? 0;
      if (run && run.runs > 0) {
        entry.visSum += run.visibility * run.runs;
        entry.visRuns += run.runs;
      }
      entry.ownedCitations += cite?.owned ?? 0;
      entry.totalCitations += cite?.total ?? 0;
      byTopic.set(topic, entry);
    }

    return Array.from(byTopic.values())
      .map(({ visSum, visRuns, ...row }) => ({
        ...row,
        avgVisibility: visRuns > 0 ? Math.round(visSum / visRuns) : null,
        ownedShare:
          row.totalCitations > 0
            ? Math.round((row.ownedCitations / row.totalCitations) * 100)
            : null,
      }))
      .sort((a, b) => b.runs - a.runs || (b.avgVisibility ?? -1) - (a.avgVisibility ?? -1));
  } catch {
    return [];
  }
}

export type CitedSource = {
  domain: string;
  /** Most recent full URL seen for the domain. */
  sampleUrl: string | null;
  citations: number;
  owned: number;
  competitors: number;
  /** Share % of all URL-bearing citations in the window. */
  share: number;
  models: string[];
  lastSeen: Date | null;
};

/**
 * Top cited sources — which pages the engines lean on when answering your
 * prompts. The AEO analogue of referring domains: it tells you where to go
 * earn a mention. Reads aeoCitations.citationUrl.
 */
export async function getCitedSources(
  ctx: AppContext,
  days = 30,
  filters: AnalyticsQueryFilters = {},
): Promise<CitedSource[]> {
  const db = getOrgDb(ctx);
  const d = clampWindowDays(days);
  const sinceSec = Math.floor(Date.now() / 1000) - d * 86400;
  try {
    const scope = await citationScope(ctx, filters);
    if (!scope) return [];
    const rows = await db
      .select({
        citationUrl: schema.aeoCitations.citationUrl,
        isOwned: schema.aeoCitations.isOwned,
        model: schema.aeoCitations.model,
        createdAt: schema.aeoCitations.createdAt,
      })
      .from(schema.aeoCitations)
      .where(
        and(
          ...scope,
          gte(schema.aeoCitations.createdAt, sinceSec),
          isNotNull(schema.aeoCitations.citationUrl),
        ),
      )
      .orderBy(desc(schema.aeoCitations.createdAt))
      .limit(5000);

    type Acc = CitedSource & { modelSet: Set<string>; lastTs: number };
    const byDomain = new Map<string, Acc>();
    for (const r of rows as Array<Record<string, unknown>>) {
      const url = String(r.citationUrl || "").trim();
      if (!url) continue;
      const domain = domainOf(url);
      if (!domain) continue;
      const ts = Number(r.createdAt || 0);
      const entry: Acc = byDomain.get(domain) ?? {
        domain,
        sampleUrl: url,
        citations: 0,
        owned: 0,
        competitors: 0,
        share: 0,
        models: [],
        lastSeen: null,
        modelSet: new Set<string>(),
        lastTs: 0,
      };
      entry.citations += 1;
      if (r.isOwned) entry.owned += 1;
      else entry.competitors += 1;
      if (r.model) entry.modelSet.add(String(r.model));
      if (ts > entry.lastTs) {
        entry.lastTs = ts;
        entry.sampleUrl = url;
      }
      byDomain.set(domain, entry);
    }

    const total = Array.from(byDomain.values()).reduce((s, e) => s + e.citations, 0);
    return Array.from(byDomain.values())
      .map(({ modelSet, lastTs, ...e }) => ({
        ...e,
        models: Array.from(modelSet).sort(),
        share: total > 0 ? Math.round((e.citations / total) * 100) : 0,
        lastSeen: lastTs > 0 ? new Date(lastTs * 1000) : null,
      }))
      .sort((a, b) => b.citations - a.citations || a.domain.localeCompare(b.domain));
  } catch {
    return [];
  }
}

export type BrandRow = {
  entityId: string;
  label: string;
  isOwned: boolean;
  faviconUrl: string | null;
  mentions: number;
  prevMentions: number | null;
  share: number;
  /** Signed change vs the previous window; null when there is no prior window. */
  change: number | null;
  models: number;
  queries: number;
  firstSeen: Date | null;
  lastSeen: Date | null;
};

/**
 * The full brand table for Visibility — every tracked entity, not the top six
 * the overview leaderboard shows, plus the reach and recency columns that make
 * a row actionable (how many engines, how many prompts, first/last seen).
 */
export async function getBrandTable(
  ctx: AppContext,
  days = 30,
  filters: AnalyticsQueryFilters = {},
): Promise<BrandRow[]> {
  const db = getOrgDb(ctx);
  // orgId scoping now lives in citationScope(), which every query below uses.
  const d = clampWindowDays(days);
  const nowSec = Math.floor(Date.now() / 1000);
  const sinceSec = nowSec - d * 86400;
  const priorSinceSec = nowSec - 2 * d * 86400;

  try {
    const scope = await citationScope(ctx, filters);
    if (!scope) return [];
    const [current, previous] = await Promise.all([
      db
        .select({
          entityId: schema.aeoCitations.entityId,
          isOwned: schema.aeoCitations.isOwned,
          mentions: count(),
          models: sql<number>`count(distinct ${schema.aeoCitations.model})`.as("models"),
          queries: sql<number>`count(distinct ${schema.aeoCitations.queryId})`.as("queries"),
          firstSeen: sql<number>`min(${schema.aeoCitations.createdAt})`.as("firstSeen"),
          lastSeen: sql<number>`max(${schema.aeoCitations.createdAt})`.as("lastSeen"),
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
        .where(and(...scope, gte(schema.aeoCitations.createdAt, sinceSec), scoredCitation()))
        .groupBy(
          schema.aeoCitations.entityId,
          schema.aeoCitations.isOwned,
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
            ...scope,
            scoredCitation(),
            gte(schema.aeoCitations.createdAt, priorSinceSec),
            sql`${schema.aeoCitations.createdAt} < ${sinceSec}`,
          ),
        )
        .groupBy(schema.aeoCitations.entityId),
    ]);

    const prevByEntity = new Map<string, number>();
    for (const p of previous as Array<Record<string, unknown>>) {
      prevByEntity.set(String(p.entityId), Number(p.mentions || 0));
    }
    const hasPrevWindow = (previous as unknown[]).length > 0;
    const total = (current as Array<Record<string, unknown>>).reduce(
      (s, r) => s + Number(r.mentions || 0),
      0,
    );

    const rows: BrandRow[] = (current as Array<Record<string, unknown>>).map((r) => {
      const entityId = String(r.entityId);
      const mentions = Number(r.mentions || 0);
      const prevMentions = hasPrevWindow ? (prevByEntity.get(entityId) ?? 0) : null;
      const toDate = (v: unknown) => (Number(v) > 0 ? new Date(Number(v) * 1000) : null);
      return {
        entityId,
        label: (r.compName as string | null) ?? humanizeEntityId(entityId),
        isOwned: !!r.isOwned,
        faviconUrl: (r.compFavicon as string | null) ?? null,
        mentions,
        prevMentions,
        share: total > 0 ? Math.round((mentions / total) * 100) : 0,
        change: prevMentions == null ? null : mentions - prevMentions,
        models: Number(r.models || 0),
        queries: Number(r.queries || 0),
        firstSeen: toDate(r.firstSeen),
        lastSeen: toDate(r.lastSeen),
      };
    });

    // Ownership is filtered in SQL by citationScope, so `share` is already a
    // share of the filtered set — no second pass here.
    return rows.sort((a, b) => b.mentions - a.mentions || a.label.localeCompare(b.label));
  } catch {
    return [];
  }
}

export type ActivityEvent = {
  id: string;
  kind: "run" | "gained" | "lost" | "visibility_up" | "visibility_down";
  at: Date;
  prompt: string;
  queryId: string;
  runId: string;
  /** Entity involved, for gained/lost. */
  entityLabel?: string;
  entityId?: string;
  isOwned?: boolean;
  visibility?: number | null;
  previousVisibility?: number | null;
  models?: number;
  avgLatencyMs?: number | null;
  simulated?: boolean;
};

export type ActivityPage = {
  events: ActivityEvent[];
  total: number;
  page: number;
  pageSize: number;
};

/**
 * The Activity stream. Previously this page showed a hardcoded 8 most recent
 * runs — a log, not a feed. What makes the page worth opening daily is what
 * CHANGED, so runs are interleaved with derived per-query diffs:
 *   gained/lost          — an entity appeared in / dropped out of the answers
 *   visibility_up/down   — the query's score moved run over run
 *
 * Diffs are computed against the immediately preceding run of the SAME query,
 * which is the only comparison that means anything (different prompts have
 * different baselines).
 */
export async function getActivityEvents(
  ctx: AppContext,
  opts: { days?: number; page?: number; pageSize?: number; type?: string | null } = {},
): Promise<ActivityPage> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const d = clampWindowDays(opts.days ?? 30);
  const pageSize = Math.min(100, Math.max(5, opts.pageSize ?? 25));
  const page = Math.max(1, opts.page ?? 1);
  const sinceSec = Math.floor(Date.now() / 1000) - d * 86400;

  const emptyPage: ActivityPage = { events: [], total: 0, page, pageSize };

  const RUN_CAP = 500;

  try {
    const windowRuns = await db
      .select({
        id: schema.aeoVisibilityRuns.id,
        queryId: schema.aeoVisibilityRuns.queryId,
        prompt: schema.aeoVisibilityRuns.prompt,
        avgVisibility: scoredRunVisibility(),
        completedAt: schema.aeoVisibilityRuns.completedAt,
      })
      .from(schema.aeoVisibilityRuns)
      .where(
        and(
          eq(schema.aeoVisibilityRuns.orgId, orgId),
          gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
        ),
      )
      .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
      .limit(RUN_CAP);

    if ((windowRuns as unknown[]).length === 0) return emptyPage;

    // Baseline runs: the newest run of each query from BEFORE the window.
    // Without these the oldest run in view has nothing to diff against, so the
    // same run reports a different history depending on the range tab — the
    // one inconsistency guaranteed to make the feed untrustworthy. Baselines
    // are compared against but never emitted.
    const queryIds = Array.from(
      new Set((windowRuns as Array<{ queryId: string }>).map((r) => String(r.queryId))),
    );
    // Newest pre-window run PER QUERY. A single global "top N by recency" would
    // let a frequently-run query crowd out a rarely-run one, leaving the latter
    // with no baseline — so whether a query got diffed would depend on how
    // often OTHER queries ran. Grouping first makes it exactly one per query.
    const baselineTimes = await db
      .select({
        queryId: schema.aeoVisibilityRuns.queryId,
        ts: sql<number>`max(${schema.aeoVisibilityRuns.completedAt})`.as("ts"),
      })
      .from(schema.aeoVisibilityRuns)
      .where(
        and(
          eq(schema.aeoVisibilityRuns.orgId, orgId),
          inArray(schema.aeoVisibilityRuns.queryId, queryIds),
          lt(schema.aeoVisibilityRuns.completedAt, sinceSec),
        ),
      )
      .groupBy(schema.aeoVisibilityRuns.queryId);

    const baselineByQuery = new Map<string, Record<string, unknown>>();
    const baselineStamps = (baselineTimes as Array<{ queryId: string; ts: number }>).filter(
      (r) => Number(r.ts) > 0,
    );
    if (baselineStamps.length > 0) {
      const priorRuns = await db
        .select({
          id: schema.aeoVisibilityRuns.id,
          queryId: schema.aeoVisibilityRuns.queryId,
          prompt: schema.aeoVisibilityRuns.prompt,
          avgVisibility: scoredRunVisibility(),
          completedAt: schema.aeoVisibilityRuns.completedAt,
        })
        .from(schema.aeoVisibilityRuns)
        .where(
          and(
            eq(schema.aeoVisibilityRuns.orgId, orgId),
            inArray(
              schema.aeoVisibilityRuns.queryId,
              baselineStamps.map((r) => String(r.queryId)),
            ),
            inArray(
              schema.aeoVisibilityRuns.completedAt,
              baselineStamps.map((r) => Number(r.ts)),
            ),
          ),
        );
      const wanted = new Map(baselineStamps.map((r) => [String(r.queryId), Number(r.ts)]));
      for (const r of priorRuns as Array<Record<string, unknown>>) {
        const q = String(r.queryId);
        if (wanted.get(q) === Number(r.completedAt) && !baselineByQuery.has(q)) {
          baselineByQuery.set(q, r);
        }
      }
    }

    const runs = [...(windowRuns as Array<Record<string, unknown>>)];
    const windowRunIds = new Set(runs.map((r) => String(r.id)));
    const allRunIds = [
      ...windowRunIds,
      ...Array.from(baselineByQuery.values(), (r) => String(r.id)),
    ];

    const [cites, resp] = await Promise.all([
      db
        .select({
          runId: schema.aeoCitations.runId,
          entityId: schema.aeoCitations.entityId,
          isOwned: schema.aeoCitations.isOwned,
          compName: schema.aeoCompetitors.name,
        })
        .from(schema.aeoCitations)
        .leftJoin(
          schema.aeoCompetitors,
          and(
            eq(schema.aeoCompetitors.orgId, schema.aeoCitations.orgId),
            eq(schema.aeoCompetitors.entityId, schema.aeoCitations.entityId),
          ),
        )
        // Scoped by run, not by time: aeoCitations.createdAt and
        // aeoVisibilityRuns.completedAt are independent columns, so a window
        // filter here can drop the citations of a run that IS in view and make
        // its brands look like they vanished.
        .where(
          and(
            eq(schema.aeoCitations.orgId, orgId),
            inArray(schema.aeoCitations.runId, allRunIds),
            scoredCitation(),
          ),
        )
        .limit(20000),
      db
        .select({
          runId: schema.aeoLlmResponses.runId,
          models: count(),
          avgLatency: sql<number>`round(avg(${schema.aeoLlmResponses.latencyMs}))`.as("avgLatency"),
          simulated:
            sql<number>`sum(case when ${schema.aeoLlmResponses.simulated} then 1 else 0 end)`.as(
              "simulated",
            ),
        })
        .from(schema.aeoLlmResponses)
        // Scoped to the runs in view. Without the runId bound this re-aggregated
        // the org's entire response history on every page load, ignoring the
        // selected window entirely.
        .where(
          and(
            eq(schema.aeoLlmResponses.orgId, orgId),
            inArray(schema.aeoLlmResponses.runId, allRunIds),
          ),
        )
        .groupBy(schema.aeoLlmResponses.runId),
    ]);

    const entitiesByRun = new Map<string, Map<string, { label: string; isOwned: boolean }>>();
    for (const c of cites as Array<Record<string, unknown>>) {
      const runId = String(c.runId);
      const entityId = String(c.entityId);
      const bucket = entitiesByRun.get(runId) ?? new Map();
      if (!bucket.has(entityId)) {
        bucket.set(entityId, {
          label: (c.compName as string | null) ?? humanizeEntityId(entityId),
          isOwned: !!c.isOwned,
        });
      }
      entitiesByRun.set(runId, bucket);
    }

    const respByRun = new Map<string, { models: number; avgLatency: number | null; sim: number }>();
    for (const r of resp as Array<Record<string, unknown>>) {
      respByRun.set(String(r.runId), {
        models: Number(r.models || 0),
        avgLatency: r.avgLatency == null ? null : Number(r.avgLatency),
        sim: Number(r.simulated || 0),
      });
    }

    // Group runs per query, oldest → newest, so each run can see its
    // predecessor. The pre-window baseline is prepended so the oldest run in
    // view still gets diffed; it is skipped when emitting.
    const byQuery = new Map<string, Array<Record<string, unknown>>>();
    for (const r of runs as Array<Record<string, unknown>>) {
      const q = String(r.queryId);
      const list = byQuery.get(q) ?? [];
      list.push(r);
      byQuery.set(q, list);
    }
    for (const [q, baseline] of baselineByQuery) {
      const list = byQuery.get(q);
      if (list) list.push(baseline);
    }

    const events: ActivityEvent[] = [];
    for (const [queryId, list] of byQuery) {
      const ordered = [...list].sort(
        (a, b) => Number(a.completedAt || 0) - Number(b.completedAt || 0),
      );
      for (let i = 0; i < ordered.length; i++) {
        const run = ordered[i];
        if (!run) continue;
        const runId = String(run.id);
        // Baseline runs exist only to give the oldest in-window run something
        // to diff against — never emitted, or the feed would show events from
        // outside the range the user selected.
        if (!windowRunIds.has(runId)) continue;
        const prev = i > 0 ? (ordered[i - 1] ?? null) : null;
        const at = new Date(Number(run.completedAt || 0) * 1000);
        const prompt = String(run.prompt || "");
        const vis = run.avgVisibility == null ? null : Math.round(Number(run.avgVisibility));
        const prevVis = prev?.avgVisibility == null ? null : Math.round(Number(prev.avgVisibility));
        const meta = respByRun.get(runId);

        events.push({
          id: `run:${runId}`,
          kind: "run",
          at,
          prompt,
          queryId,
          runId,
          visibility: vis,
          previousVisibility: prevVis,
          models: meta?.models ?? 0,
          avgLatencyMs: meta?.avgLatency ?? null,
          simulated: (meta?.sim ?? 0) > 0,
        });

        if (prev && vis != null && prevVis != null && vis !== prevVis) {
          const delta = vis - prevVis;
          if (Math.abs(delta) >= 5) {
            events.push({
              id: `vis:${runId}`,
              kind: delta > 0 ? "visibility_up" : "visibility_down",
              at,
              prompt,
              queryId,
              runId,
              visibility: vis,
              previousVisibility: prevVis,
            });
          }
        }

        if (prev) {
          const now = entitiesByRun.get(runId) ?? new Map();
          const before = entitiesByRun.get(String(prev.id)) ?? new Map();
          for (const [entityId, info] of now) {
            if (!before.has(entityId)) {
              events.push({
                id: `gain:${runId}:${entityId}`,
                kind: "gained",
                at,
                prompt,
                queryId,
                runId,
                entityId,
                entityLabel: info.label,
                isOwned: info.isOwned,
              });
            }
          }
          for (const [entityId, info] of before) {
            if (!now.has(entityId)) {
              events.push({
                id: `lost:${runId}:${entityId}`,
                kind: "lost",
                at,
                prompt,
                queryId,
                runId,
                entityId,
                entityLabel: info.label,
                isOwned: info.isOwned,
              });
            }
          }
        }
      }
    }

    const wanted =
      opts.type && opts.type !== "all"
        ? events.filter((e) => (opts.type === "changes" ? e.kind !== "run" : e.kind === opts.type))
        : events;

    wanted.sort((a, b) => b.at.getTime() - a.at.getTime());
    const start = (page - 1) * pageSize;
    return {
      events: wanted.slice(start, start + pageSize),
      total: wanted.length,
      page,
      pageSize,
    };
  } catch {
    return emptyPage;
  }
}

export type ActivityStats = {
  runs: number;
  prevRuns: number | null;
  avgVisibility: number | null;
  prevAvgVisibility: number | null;
  answers: number;
  avgLatencyMs: number | null;
  simulatedAnswers: number;
  queriesCovered: number;
};

/** KPI row for Activity: throughput and health of the checks themselves. */
export async function getActivityStats(ctx: AppContext, days = 30): Promise<ActivityStats> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const d = clampWindowDays(days);
  const nowSec = Math.floor(Date.now() / 1000);
  const sinceSec = nowSec - d * 86400;
  const priorSinceSec = nowSec - 2 * d * 86400;

  const empty: ActivityStats = {
    runs: 0,
    prevRuns: null,
    avgVisibility: null,
    prevAvgVisibility: null,
    answers: 0,
    avgLatencyMs: null,
    simulatedAnswers: 0,
    queriesCovered: 0,
  };

  try {
    const [cur, prev, answers] = await Promise.all([
      db
        .select({
          runs: count(),
          visibility: sql<number>`round(avg(${scoredRunVisibility()}))`.as("visibility"),
          queries: sql<number>`count(distinct ${schema.aeoVisibilityRuns.queryId})`.as("queries"),
        })
        .from(schema.aeoVisibilityRuns)
        .where(
          and(
            eq(schema.aeoVisibilityRuns.orgId, orgId),
            gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
          ),
        ),
      db
        .select({
          runs: count(),
          visibility: sql<number>`round(avg(${scoredRunVisibility()}))`.as("visibility"),
        })
        .from(schema.aeoVisibilityRuns)
        .where(
          and(
            eq(schema.aeoVisibilityRuns.orgId, orgId),
            gte(schema.aeoVisibilityRuns.completedAt, priorSinceSec),
            sql`${schema.aeoVisibilityRuns.completedAt} < ${sinceSec}`,
          ),
        ),
      db
        .select({
          answers: count(),
          avgLatency: sql<number>`round(avg(${schema.aeoLlmResponses.latencyMs}))`.as("avgLatency"),
          simulated:
            sql<number>`sum(case when ${schema.aeoLlmResponses.simulated} then 1 else 0 end)`.as(
              "simulated",
            ),
        })
        .from(schema.aeoLlmResponses)
        .innerJoin(
          schema.aeoVisibilityRuns,
          and(
            eq(schema.aeoVisibilityRuns.id, schema.aeoLlmResponses.runId),
            // Defence in depth: getOrgDb is a no-op today, so the per-query
            // WHERE is the only tenant boundary — scope both sides of the join.
            eq(schema.aeoVisibilityRuns.orgId, orgId),
          ),
        )
        .where(
          and(
            eq(schema.aeoLlmResponses.orgId, orgId),
            gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
          ),
        ),
    ]);

    const c = (cur as Array<Record<string, unknown>>)[0];
    const p = (prev as Array<Record<string, unknown>>)[0];
    const a = (answers as Array<Record<string, unknown>>)[0];
    const prevRuns = Number(p?.runs || 0);

    return {
      runs: Number(c?.runs || 0),
      prevRuns: prevRuns > 0 ? prevRuns : null,
      avgVisibility: c?.visibility == null ? null : Number(c.visibility),
      prevAvgVisibility: p?.visibility == null ? null : Number(p.visibility),
      answers: Number(a?.answers || 0),
      avgLatencyMs: a?.avgLatency == null ? null : Number(a.avgLatency),
      simulatedAnswers: Number(a?.simulated || 0),
      queriesCovered: Number(c?.queries || 0),
    };
  } catch {
    return empty;
  }
}

export type MentionRow = {
  /** ISO 8601 UTC of the citation. */
  date: string;
  prompt: string | null;
  topic: string | null;
  brand: string;
  isOwned: boolean;
  model: string;
  providerRoute: string | null;
  snippet: string | null;
  simulated: boolean;
};

/**
 * Row-level citations for the `dataset=mentions` CSV export: one row per
 * detected brand mention, joined to its query (prompt/topic), the tracked
 * competitor (readable brand name), and the response row (provider route +
 * simulated flag, joined on runId+model — never citations.queryId, which is
 * nullable). Deliberately NO responseText column: verbatim answers ship in the
 * archive zip; a multi-KB free-text column would wreck the spreadsheet use
 * case this dataset exists for. Honors the same filters as every other report.
 */
export async function getMentionRows(
  ctx: AppContext,
  days = 30,
  filters: AnalyticsQueryFilters = {},
): Promise<MentionRow[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const d = clampWindowDays(days);
  const sinceSec = Math.floor(Date.now() / 1000) - d * 86400;
  try {
    const scope = await citationScope(ctx, filters);
    if (!scope) return [];
    const rows = await db
      .select({
        createdAt: schema.aeoCitations.createdAt,
        snippet: schema.aeoCitations.snippet,
        entityId: schema.aeoCitations.entityId,
        isOwned: schema.aeoCitations.isOwned,
        model: schema.aeoCitations.model,
        prompt: sql<
          string | null
        >`coalesce(${schema.aeoQueries.prompt}, ${schema.aeoVisibilityRuns.prompt})`,
        topic: schema.aeoQueries.topic,
        brand: schema.aeoCompetitors.name,
        providerRoute: schema.aeoLlmResponses.providerRoute,
        simulated: schema.aeoLlmResponses.simulated,
      })
      .from(schema.aeoCitations)
      // Recover prompt/topic through the RUN (runId is authoritative);
      // citations.queryId is nullable on legacy rows and would blank both.
      .leftJoin(
        schema.aeoVisibilityRuns,
        eq(schema.aeoCitations.runId, schema.aeoVisibilityRuns.id),
      )
      .leftJoin(schema.aeoQueries, eq(schema.aeoVisibilityRuns.queryId, schema.aeoQueries.id))
      .leftJoin(
        schema.aeoCompetitors,
        and(
          eq(schema.aeoCompetitors.orgId, orgId),
          eq(schema.aeoCompetitors.entityId, schema.aeoCitations.entityId),
        ),
      )
      .leftJoin(
        schema.aeoLlmResponses,
        and(
          eq(schema.aeoLlmResponses.runId, schema.aeoCitations.runId),
          eq(schema.aeoLlmResponses.model, schema.aeoCitations.model),
        ),
      )
      .where(and(...scope, gte(schema.aeoCitations.createdAt, sinceSec)))
      .orderBy(desc(schema.aeoCitations.createdAt))
      .limit(10_000);
    return (rows as Array<Record<string, unknown>>).map((r) => ({
      date: r.createdAt ? new Date(Number(r.createdAt) * 1000).toISOString() : "",
      prompt: (r.prompt as string | null) ?? null,
      topic: (r.topic as string | null) ?? null,
      brand: (r.brand as string | null) ?? humanizeEntityId(String(r.entityId)),
      isOwned: !!r.isOwned,
      model: String(r.model),
      providerRoute: (r.providerRoute as string | null) ?? null,
      snippet: (r.snippet as string | null) ?? null,
      simulated: !!r.simulated,
    }));
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[report-queries] getMentionRows error (returning [])", err);
    }
    return [];
  }
}

export type UncitedPromptRow = {
  queryId: string;
  prompt: string;
  topic: string | null;
  runs: number;
  competitorCitations: number;
  distinctCompetitors: number;
  topCompetitor: { entityId: string; label: string; citations: number } | null;
};

/**
 * Prompts where competitors earn citations but the tracked brand earns none.
 * Run counts and citation counts are queried separately so joining several
 * citation rows can never inflate the number of checks shown to the user.
 */
export async function getUncitedPrompts(
  ctx: AppContext,
  days = 30,
  filters: AnalyticsQueryFilters = {},
): Promise<UncitedPromptRow[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const sinceSec = Math.floor(Date.now() / 1000) - clampWindowDays(days) * 86400;

  // An owned-only filter and a competitor-gap report describe disjoint sets.
  if (filters.owned === "owned") return [];

  try {
    const runScope = [
      eq(schema.aeoQueries.orgId, orgId),
      eq(schema.aeoVisibilityRuns.orgId, orgId),
      gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
    ];
    if (filters.queryId) runScope.push(eq(schema.aeoQueries.id, filters.queryId));
    if (filters.topic) runScope.push(eq(schema.aeoQueries.topic, filters.topic));

    const citationScope = [
      eq(schema.aeoCitations.orgId, orgId),
      scoredCitation(),
      eq(schema.aeoVisibilityRuns.orgId, orgId),
      eq(schema.aeoQueries.orgId, orgId),
      gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
    ];
    if (filters.queryId) citationScope.push(eq(schema.aeoQueries.id, filters.queryId));
    if (filters.topic) citationScope.push(eq(schema.aeoQueries.topic, filters.topic));
    if (filters.model) citationScope.push(eq(schema.aeoCitations.model, filters.model));

    const [runRows, citationRows] = await Promise.all([
      db
        .select({
          queryId: schema.aeoQueries.id,
          prompt: schema.aeoQueries.prompt,
          topic: schema.aeoQueries.topic,
          runs: count(),
        })
        .from(schema.aeoQueries)
        .innerJoin(
          schema.aeoVisibilityRuns,
          and(
            eq(schema.aeoVisibilityRuns.queryId, schema.aeoQueries.id),
            eq(schema.aeoVisibilityRuns.orgId, schema.aeoQueries.orgId),
          ),
        )
        .where(and(...runScope))
        .groupBy(schema.aeoQueries.id, schema.aeoQueries.prompt, schema.aeoQueries.topic),
      db
        .select({
          queryId: schema.aeoQueries.id,
          entityId: schema.aeoCitations.entityId,
          isOwned: schema.aeoCitations.isOwned,
          label: schema.aeoCompetitors.name,
          citations: count(),
        })
        .from(schema.aeoCitations)
        .innerJoin(
          schema.aeoVisibilityRuns,
          and(
            eq(schema.aeoVisibilityRuns.id, schema.aeoCitations.runId),
            eq(schema.aeoVisibilityRuns.orgId, schema.aeoCitations.orgId),
          ),
        )
        .innerJoin(
          schema.aeoQueries,
          and(
            eq(schema.aeoQueries.id, schema.aeoVisibilityRuns.queryId),
            eq(schema.aeoQueries.orgId, schema.aeoVisibilityRuns.orgId),
          ),
        )
        .leftJoin(
          schema.aeoCompetitors,
          and(
            eq(schema.aeoCompetitors.orgId, orgId),
            eq(schema.aeoCompetitors.entityId, schema.aeoCitations.entityId),
          ),
        )
        .where(and(...citationScope))
        .groupBy(
          schema.aeoQueries.id,
          schema.aeoCitations.entityId,
          schema.aeoCitations.isOwned,
          schema.aeoCompetitors.name,
        ),
    ]);

    type Competitor = { entityId: string; label: string; citations: number };
    const citationsByQuery = new Map<
      string,
      { owned: number; competitors: Map<string, Competitor> }
    >();
    for (const row of citationRows as Array<Record<string, unknown>>) {
      const queryId = String(row.queryId);
      const entry = citationsByQuery.get(queryId) ?? {
        owned: 0,
        competitors: new Map<string, Competitor>(),
      };
      const citations = Number(row.citations || 0);
      if (row.isOwned) {
        entry.owned += citations;
      } else {
        const entityId = String(row.entityId);
        if (!filters.entityId || filters.entityId === entityId) {
          entry.competitors.set(entityId, {
            entityId,
            label: (row.label as string | null) ?? humanizeEntityId(entityId),
            citations,
          });
        }
      }
      citationsByQuery.set(queryId, entry);
    }

    const result: UncitedPromptRow[] = [];
    for (const row of runRows as Array<Record<string, unknown>>) {
      const queryId = String(row.queryId);
      const citation = citationsByQuery.get(queryId);
      if (!citation || citation.owned > 0) continue;
      const competitors = Array.from(citation.competitors.values()).sort(
        (a, b) => b.citations - a.citations || a.label.localeCompare(b.label),
      );
      const competitorCitations = competitors.reduce((sum, item) => sum + item.citations, 0);
      if (competitorCitations === 0) continue;
      result.push({
        queryId,
        prompt: String(row.prompt),
        topic: (row.topic as string | null) ?? null,
        runs: Number(row.runs || 0),
        competitorCitations,
        distinctCompetitors: competitors.length,
        topCompetitor: competitors[0] ?? null,
      });
    }

    return result
      .sort(
        (a, b) => b.competitorCitations - a.competitorCitations || a.prompt.localeCompare(b.prompt),
      )
      .slice(0, 20);
  } catch {
    return [];
  }
}

export type GapSource = {
  domain: string;
  sampleUrl: string;
  count: number;
  models: string[];
  /** Unix timestamp in seconds of the newest answer containing this host. */
  lastSeen: number | null;
};

export type GapSourceResponse = {
  responseText: string;
  model: string;
  completedAt: number | null;
};

/** Pure, bounded aggregation kept separate so URL grouping is DB-free testable. */
export function aggregateGapSources(
  rows: GapSourceResponse[],
  ownDomains: ReadonlySet<string>,
): GapSource[] {
  type Accumulator = GapSource & { modelSet: Set<string> };
  const normalizedOwnDomains = Array.from(ownDomains, (domain) => hostOf(domain)).filter(Boolean);
  const isOwnedDomain = (domain: string) =>
    normalizedOwnDomains.some((owned) => domain === owned || domain.endsWith(`.${owned}`));
  const byDomain = new Map<string, Accumulator>();

  for (const row of rows) {
    for (const found of extractUrls(row.responseText)) {
      const domain = hostOf(found.url);
      if (!domain || isOwnedDomain(domain)) continue;
      const entry: Accumulator = byDomain.get(domain) ?? {
        domain,
        sampleUrl: found.url,
        count: 0,
        models: [],
        lastSeen: null,
        modelSet: new Set<string>(),
      };
      entry.count += 1;
      if (row.model) entry.modelSet.add(row.model);
      if (
        !entry.sampleUrl ||
        (row.completedAt != null && (entry.lastSeen == null || row.completedAt > entry.lastSeen))
      ) {
        entry.sampleUrl = found.url;
      }
      if (row.completedAt != null && (entry.lastSeen == null || row.completedAt > entry.lastSeen)) {
        entry.lastSeen = row.completedAt;
      }
      byDomain.set(domain, entry);
    }
  }

  return Array.from(byDomain.values())
    .map(({ modelSet, ...row }) => ({ ...row, models: Array.from(modelSet).sort() }))
    .sort((a, b) => b.count - a.count || a.domain.localeCompare(b.domain))
    .slice(0, 15);
}

/** Domains cited in answers where the tracked brand was not mentioned. */
export async function getGapSources(
  ctx: AppContext,
  days = 30,
  filters: AnalyticsQueryFilters = {},
): Promise<GapSource[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const sinceSec = Math.floor(Date.now() / 1000) - clampWindowDays(days) * 86400;

  if (filters.owned === "owned") return [];

  try {
    const responseScope = [
      eq(schema.aeoLlmResponses.orgId, orgId),
      eq(schema.aeoVisibilityRuns.orgId, orgId),
      eq(schema.aeoQueries.orgId, orgId),
      eq(schema.aeoLlmResponses.mention, false),
      scoredResponse(),
      gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
    ];
    if (filters.model) responseScope.push(eq(schema.aeoLlmResponses.model, filters.model));
    if (filters.queryId) responseScope.push(eq(schema.aeoQueries.id, filters.queryId));
    if (filters.topic) responseScope.push(eq(schema.aeoQueries.topic, filters.topic));

    const selectFields = {
      responseText: schema.aeoLlmResponses.responseText,
      model: schema.aeoLlmResponses.model,
      completedAt: schema.aeoVisibilityRuns.completedAt,
    };
    const responseJoins = db
      .select(selectFields)
      .from(schema.aeoLlmResponses)
      .innerJoin(
        schema.aeoVisibilityRuns,
        and(
          eq(schema.aeoVisibilityRuns.id, schema.aeoLlmResponses.runId),
          eq(schema.aeoVisibilityRuns.orgId, schema.aeoLlmResponses.orgId),
        ),
      )
      .innerJoin(
        schema.aeoQueries,
        and(
          eq(schema.aeoQueries.id, schema.aeoVisibilityRuns.queryId),
          eq(schema.aeoQueries.orgId, schema.aeoVisibilityRuns.orgId),
        ),
      );

    const [ownedRows, responseRows] = await Promise.all([
      db
        .select({ website: schema.aeoCompetitors.website })
        .from(schema.aeoCompetitors)
        .where(
          and(eq(schema.aeoCompetitors.orgId, orgId), eq(schema.aeoCompetitors.isOwned, true)),
        ),
      filters.entityId || filters.owned === "competitor"
        ? responseJoins
            .innerJoin(
              schema.aeoCitations,
              and(
                eq(schema.aeoCitations.orgId, orgId),
                eq(schema.aeoCitations.runId, schema.aeoLlmResponses.runId),
                eq(schema.aeoCitations.model, schema.aeoLlmResponses.model),
                eq(schema.aeoCitations.isOwned, false),
                filters.entityId ? eq(schema.aeoCitations.entityId, filters.entityId) : sql`1 = 1`,
              ),
            )
            .where(and(...responseScope))
            .groupBy(
              schema.aeoLlmResponses.id,
              schema.aeoLlmResponses.responseText,
              schema.aeoLlmResponses.model,
              schema.aeoVisibilityRuns.completedAt,
            )
            .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
            .limit(1500)
        : responseJoins
            .where(and(...responseScope))
            .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
            .limit(1500),
    ]);

    const ownDomains = new Set(
      (ownedRows as Array<{ website: string | null }>)
        .map((row) => hostOf(row.website ?? ""))
        .filter(Boolean),
    );
    return aggregateGapSources(responseRows as GapSourceResponse[], ownDomains);
  } catch {
    return [];
  }
}

export type AnswerRow = {
  /** ISO 8601 UTC of the run, same formatting as getMentionRows. */
  date: string;
  runId: string;
  queryId: string;
  prompt: string;
  topic: string | null;
  /** aeo_llm_responses.model — the engine label, not the provider's model id. */
  engine: string;
  providerModel: string | null;
  providerRoute: string | null;
  /** Stored mention flag: the answer named the owned brand. */
  mention: boolean;
  /** "{name} #{rank}" joined by " | ", owned brand first. Empty when none match. */
  brandsNamed: string;
  latencyMs: number | null;
  simulated: boolean;
  /** Unique hosts from the answer, in order of appearance. */
  sourceDomains: string;
  /** Verbatim responseText. Not trimmed. */
  answerText: string;
};

/** Full answers are large; the CSV is for a person, not a warehouse pull. */
const ANSWER_EXPORT_LIMIT = 2000;

function brandsNamedOf(
  text: string,
  entities: EntityTerms[],
  names: ReadonlyMap<string, string>,
): string {
  const stats = mentionStats(text, entities);
  if (stats.length === 0) return "";
  return [...stats]
    .sort((a, b) => Number(b.isOwned) - Number(a.isOwned) || a.rank - b.rank)
    .map((stat) => `${names.get(stat.entityId) ?? stat.entityId} #${stat.rank}`)
    .join(" | ");
}

function sourceDomainsOf(text: string): string {
  const seen = new Set<string>();
  const hosts: string[] = [];
  for (const found of extractUrls(text)) {
    const host = hostOf(found.url);
    if (!host || seen.has(host)) continue;
    seen.add(host);
    hosts.push(host);
  }
  return hosts.join(" | ");
}

export function shapeAnswerRow(
  row: {
    completedAt: number | null;
    runId: string;
    queryId: string;
    prompt: string;
    topic: string | null;
    model: string;
    providerModel: string | null;
    providerRoute: string | null;
    mention: boolean;
    latencyMs: number | null;
    simulated: boolean;
    responseText: string;
  },
  entities: EntityTerms[],
  names: ReadonlyMap<string, string>,
): AnswerRow {
  const text = row.responseText ?? "";
  return {
    date: row.completedAt ? new Date(Number(row.completedAt) * 1000).toISOString() : "",
    runId: row.runId,
    queryId: row.queryId,
    prompt: row.prompt ?? "",
    topic: row.topic ?? null,
    engine: row.model,
    providerModel: row.providerModel ?? null,
    providerRoute: row.providerRoute ?? null,
    mention: !!row.mention,
    brandsNamed: brandsNamedOf(text, entities, names),
    latencyMs: row.latencyMs == null ? null : Number(row.latencyMs),
    simulated: !!row.simulated,
    sourceDomains: sourceDomainsOf(text),
    answerText: text,
  };
}

/**
 * One row per engine answer for the `dataset=answers` CSV. Verbatim text is
 * the point of this dataset — mentions export a snippet instead, on purpose.
 * `model`, `queryId`, and `topic` narrow the rows. `entityId` and `owned` are
 * accepted and ignored: an answer is not a per-brand record.
 */
export async function getAnswerRows(
  ctx: AppContext,
  days = 30,
  filters: AnalyticsQueryFilters = {},
): Promise<AnswerRow[]> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const sinceSec = Math.floor(Date.now() / 1000) - clampWindowDays(days) * 86400;
  try {
    const scope = [
      eq(schema.aeoLlmResponses.orgId, orgId),
      eq(schema.aeoVisibilityRuns.orgId, orgId),
      eq(schema.aeoQueries.orgId, orgId),
      gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
    ];
    if (filters.model) scope.push(eq(schema.aeoLlmResponses.model, filters.model));
    if (filters.queryId) scope.push(eq(schema.aeoQueries.id, filters.queryId));
    if (filters.topic) scope.push(eq(schema.aeoQueries.topic, filters.topic));

    const [compRows, rows] = await Promise.all([
      db
        .select({
          entityId: schema.aeoCompetitors.entityId,
          name: schema.aeoCompetitors.name,
          aliases: schema.aeoCompetitors.aliases,
          matchCaseSensitive: schema.aeoCompetitors.matchCaseSensitive,
          isOwned: schema.aeoCompetitors.isOwned,
        })
        .from(schema.aeoCompetitors)
        .where(eq(schema.aeoCompetitors.orgId, orgId)),
      db
        .select({
          completedAt: schema.aeoVisibilityRuns.completedAt,
          runId: schema.aeoLlmResponses.runId,
          queryId: schema.aeoQueries.id,
          prompt: schema.aeoQueries.prompt,
          topic: schema.aeoQueries.topic,
          model: schema.aeoLlmResponses.model,
          providerModel: schema.aeoLlmResponses.providerModel,
          providerRoute: schema.aeoLlmResponses.providerRoute,
          mention: schema.aeoLlmResponses.mention,
          latencyMs: schema.aeoLlmResponses.latencyMs,
          simulated: schema.aeoLlmResponses.simulated,
          responseText: schema.aeoLlmResponses.responseText,
        })
        .from(schema.aeoLlmResponses)
        .innerJoin(
          schema.aeoVisibilityRuns,
          and(
            eq(schema.aeoVisibilityRuns.id, schema.aeoLlmResponses.runId),
            eq(schema.aeoVisibilityRuns.orgId, schema.aeoLlmResponses.orgId),
          ),
        )
        .innerJoin(
          schema.aeoQueries,
          and(
            eq(schema.aeoQueries.id, schema.aeoVisibilityRuns.queryId),
            eq(schema.aeoQueries.orgId, schema.aeoVisibilityRuns.orgId),
          ),
        )
        .where(and(...scope))
        .orderBy(desc(schema.aeoVisibilityRuns.completedAt))
        .limit(ANSWER_EXPORT_LIMIT),
    ]);

    const entities = entityTermsOf(compRows);
    const names = new Map(compRows.map((comp) => [comp.entityId, comp.name]));
    return (rows as Array<Record<string, unknown>>).map((row) =>
      shapeAnswerRow(
        {
          completedAt: row.completedAt == null ? null : Number(row.completedAt),
          runId: String(row.runId),
          queryId: String(row.queryId),
          prompt: String(row.prompt ?? ""),
          topic: (row.topic as string | null) ?? null,
          model: String(row.model),
          providerModel: (row.providerModel as string | null) ?? null,
          providerRoute: (row.providerRoute as string | null) ?? null,
          mention: !!row.mention,
          latencyMs: row.latencyMs == null ? null : Number(row.latencyMs),
          simulated: !!row.simulated,
          responseText: String(row.responseText ?? ""),
        },
        entities,
        names,
      ),
    );
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[report-queries] getAnswerRows error (returning [])", err);
    }
    return [];
  }
}
