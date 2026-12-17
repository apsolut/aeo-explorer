"use server";

import { and, count, eq, inArray, ne, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { env } from "@/lib/config/env";
import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { checkDailyChecks } from "@/lib/showcase/enforce";
import { UserFacingError } from "@/lib/tenancy/errors";
import {
  BUILT_IN_LIMITS,
  effectiveQuestionCap,
  getShowcaseLimits,
  showcaseMessage,
} from "@/lib/showcase/limits";
import { aeoRunBlockedReason } from "@/lib/ai/usage"; // fail-closed spend gate for AEO runs (control-plane db inside; getOrgDb is data-plane only)
import {
  aeoAiConfigs,
  aeoCitations,
  aeoCompetitors,
  aeoLlmResponses,
  aeoQueries,
  aeoVisibilityRuns,
} from "@/lib/db/schema";
import { encryptKey } from "@/lib/security/encrypt";
import { AEO_CADENCES, type AeoCadence } from "./lib/constants";
import { readDefaultScanCadence } from "./scan-schedule";
import { persistVisibilityRun } from "./persist-run";
import { isProtectedOrg, keyGateBlockedReason } from "./lib/demo-orgs";
import { assertCan, can, getOrgDb } from "@/lib/tenancy";
import { orgAction } from "@/shared/lib/action";

/** Showcase / protected orgs: writes are owner/admin (aeo:run). Members may only read. */
function assertProtectedAeoWrite(ctx: {
  org: { id: string };
  member: { role: "owner" | "admin" | "member" };
}) {
  if (isProtectedOrg(ctx.org.id)) {
    assertCan(ctx, "aeo:run");
  }
}
import { getAeoLlmResponse } from "./monitor-core";
import {
  bustDashboardCache,
  CANONICAL_AEO_MODELS,
  getAeoAiConfig,
  getEffectiveAeoModels,
  getModelChartRuns,
  getMonitorOverview,
  listAeoCompetitors,
  listAeoQueries,
  listAeoTopics,
  sanitizeAeoAiConfigForClient,
} from "./queries";

// Note: sim models now resolved dynamically via getEffectiveAeoModels(ctx) inside run handler (respects aeoAiConfigs).
// Centralized CANONICAL_AEO_MODELS used as fallback.

/**
 * NOTE: Hardcoded ENTITIES removed (per task). runAll now loads real aeoCompetitors via listAeoCompetitors(ctx).
 * For citations: use loaded competitors' entityId + name (owned marked by isOwned).
 * If none tracked, only insert owned citations (using 'brand' fallback entityId) — no demo/fake competitors in prod.
 * Citation snippets are the *actual* LLM response text (mr.snippet) for both owned and competitors — ensures trustworthy data for hub/pages. Detection (detectMentionedEntities) decides *which* entities get rows per response.
 */

// detectMentionedEntities / getAeoLlmResponse / computeVisibility moved to monitor-core.ts (SEC-21: no "use server").

/**
 * Core run logic (reusable). Seeds bootstrap/example queries if none active (so Run All is always useful on dashboard for new orgs). Never demo data.
 * Inserts runs + llm responses for full data model.
 * (Implementation lives inside the orgAction handler below; this stub was removed for cleanliness.)
 */

/**
 * Server action for Run All from dashboard or monitor.
 * Uses orgAction pipeline + aeo:run permission.
 * ERROR/LLM ROBUSTNESS (audit aligned):
 * - Per-query try/catch: single query LLM/DB fail continues batch (partial success ok, runsCreated counts only good).
 * - Per-model inside getAeoLlmResponse: any bad key / generate err / absent key -> safe simulateLlmResponse (no crash, data flows).
 * - Seed per-item try; list fetch wrapped; getMonitor wrapped.
 * - Rate limit / usage gate early return BEFORE reval (dashboard no phantom update).
 * - Revalidate + bust only on paths that did work (or best-effort).
 * - Returns shape inspected by client panel for rateLimited etc toasts + revert.
 */
export const runAllActiveQueries = orgAction(
  z.object({
    /** User-chosen framing for this manual batch (see ANSWER_STYLES). The
     * scheduled runner never sets it, so cron trends stay on the default. */
    answerStyle: z.enum(["spartan", "short", "detailed", "raw"]).optional(),
  }),
  "aeo:run",
  async ({ answerStyle }, ctx) => {
    const db = getOrgDb(ctx);
    const orgId = ctx.org.id;
    // Fixed-window rate limit (shared impl mem+upstash): 3 runs / 10min per org. Matches doc + confirm pattern. Early return shape for client (rateLimited).
    const RUN_RATE_KEY = `aeo:run:${orgId}`;
    if (!(await rateLimit(RUN_RATE_KEY, { limit: 3, windowMs: 10 * 60 * 1000 }))) {
      return { runsCreated: 0, queriesRun: 0, rateLimited: true };
    }

    // fetch active (filter client side to avoid typing variance)
    // STRICT real-data only: no auto-seeding of example queries.
    // When zero active queries, we return early with 0 runs (UI shows canonical EmptyState + "Add first query → /monitor").
    // This enforces "real user data or nothing" — no unsolicited synthetic rows in org DB.
    let active: any[] = [];
    try {
      const all = await listAeoQueries(ctx);
      active = all.filter((q: any) => !!q.isActive);
    } catch (e) {
      console.error("[aeo:run] listAeoQueries failed (treating as 0 for partial resilience):", e);
      active = [];
    }

    if (active.length === 0) {
      return { runsCreated: 0, queriesRun: 0 };
    }

    let runsCreated = 0;

    // Respect per-org AI config (enabledModels) for the swarm models used in this run.
    // cfg = await getAeoAiConfig(ctx) used below to drive real LLM calls (byok/env) or fallback sim per task.
    // (sim remains available+used as fallback; real only when keys present.)
    // Fail CLOSED. This gate used to sit in a try/catch that only logged, so a
    // transient DB error let the run proceed unmetered — and took the
    // JOBS_DISABLED kill switch down with it, since both live behind the same
    // check. An unavailable gate must mean "don't spend", never "spend freely".
    try {
      const blocked = await aeoRunBlockedReason(orgId);
      if (blocked) {
        return { runsCreated: 0, queriesRun: active.length, error: blocked };
      }
    } catch (e) {
      console.error("[aeo:run] budget gate unavailable — refusing to run", e);
      return {
        runsCreated: 0,
        queriesRun: active.length,
        error: "Spend limits are temporarily unavailable. Please try again shortly.",
      };
    }
    const cfg = await getAeoAiConfig(ctx);
    // BYOK gate: a demo sandbox must bring its own provider key. Refuse with a
    // clear next step rather than falling through to the simulator — the user
    // asked for a real check, and silently filling their workspace with sample
    // rows answers a question they didn't ask.
    const keyBlocked = keyGateBlockedReason(orgId, cfg);
    if (keyBlocked) {
      return { runsCreated: 0, queriesRun: active.length, error: keyBlocked };
    }
    // Public showcase: daily check allowance per workspace (no-op unless
    // SHOWCASE_LIMITS_ENABLED=true; operator orgs exempt). Cost = questions checked.
    const checksRefused = await checkDailyChecks(
      orgId,
      Math.min(active.length, 25),
      isProtectedOrg(orgId),
    );
    if (checksRefused) {
      return { runsCreated: 0, queriesRun: active.length, error: checksRefused };
    }
    const allowEnvKeys = isProtectedOrg(orgId);
    let effectiveModels = await getEffectiveAeoModels(ctx);
    // ROBUSTNESS: never allow zero models even if config returns []; always at least canonical.
    // Prevents silent zero-run (vis=0, no inserts) on misconfig / empty enabledModels edge.
    if (!Array.isArray(effectiveModels) || effectiveModels.length === 0) {
      effectiveModels = [...CANONICAL_AEO_MODELS];
    } else {
      effectiveModels = [...effectiveModels]; // defensive copy (used for swarm -> cites + plans)
    }

    // Load REAL competitors for this org from DB (listAeoCompetitors). Never hardcoded ENTITIES (except demo seed script). All real, no demo in prod paths.
    // entityId used for citations; name used in snippets + enrichment in queries (via left join).
    // aliases carried for accurate mention detection from LLM responses.
    let trackedComps: Array<{
      entityId: string;
      name: string;
      isOwned: boolean;
      aliases: string[];
      website?: string | null;
      matchCaseSensitive?: boolean;
    }> = [];
    try {
      const compRows = await listAeoCompetitors(ctx);
      trackedComps = compRows.map((c) => ({
        entityId: c.entityId,
        name: c.name,
        isOwned: !!c.isOwned,
        aliases: Array.isArray(c.aliases) ? c.aliases : [],
        website: c.website ?? null,
        matchCaseSensitive: !!c.matchCaseSensitive,
      }));
    } catch {
      // proceed with [] — only owned citations will be written if any mentions
      // SEC-30: non-empty; intentional no-op for optional cites (no console spam)
    }

    // Derive owned for simulation text + citation entity (prefer isOwned entry; real fallback uses org slug-derived)
    const ownedComp = trackedComps.find((c) => c.isOwned) || {
      entityId: "brand",
      name: "Your Brand",
      aliases: [] as string[],
    };
    const ownedEntityId = ownedComp.entityId;
    const ownedNameForSim = ownedComp.name;

    // === SCALE GUARDS (perf + cost for beta many-orgs / many-runs) ===
    // Rate already checked early with fixed-window (3/10m). (removed dup to avoid double-count + ensure consistent limit)

    // Cap queries per run to bound LLM spend + wall time even if org adds 100s of queries.
    // Prevents one org from monopolizing worker/cron or provider quotas at scale.
    const MAX_QUERIES_PER_RUN = 25;
    const queriesToRun = active.slice(0, MAX_QUERIES_PER_RUN);
    const wasCapped = active.length > MAX_QUERIES_PER_RUN;

    // Production scale: limit concurrent LLM calls across the swarm (batched).
    // Prevents thundering herd, cost explosions and provider rate limits.
    // MODEL_CONCURRENCY for per-query models; QUERY_CONCURRENCY for outer queries (mapWithConcurrency).
    // Combined keeps LLM parallel safe for beta Ahrefs-scale (many orgs + queries) while bounding wall time/cost.
    // Per spec: concurrency(4) for engine (real trackedComps + multi-LLM).
    const MODEL_CONCURRENCY = 4;
    const QUERY_CONCURRENCY = 4;

    async function mapWithConcurrency<T, R>(
      items: T[],
      limit: number,
      fn: (item: T, index: number) => Promise<R>,
    ): Promise<R[]> {
      const results: R[] = [];
      for (let start = 0; start < items.length; start += limit) {
        const slice = items.slice(start, start + limit);
        const baseIdx = start;
        const batch = await Promise.all(slice.map((item, j) => fn(item, baseIdx + j)));
        results.push(...batch);
      }
      return results;
    }

    // Use mapWithConcurrency for queries (scale fix) — serial replaced by limited parallel for Ahrefs beta readiness. concurrency(4).
    // runsCreated accumulated from deltas (inner tx still owns per-query persistence).
    const perQueryWork = async (q: any): Promise<number> => {
      try {
        const midBlocked = await aeoRunBlockedReason(orgId);
        if (midBlocked) return 0;
        // Per-query try for robustness (error handling / edge cases): transient provider, bad snippet edge, insert constraint etc.
        // A failure here continues the batch instead of aborting other queries' data.
        // Per-model inside already safe (LLM -> sim).
        // Per-model: try real generateText (BYOK/env via cfg) else fallback sim.
        const rivalsForRun = trackedComps.filter((e) => !e.isOwned);
        const modelResults = await mapWithConcurrency(effectiveModels, MODEL_CONCURRENCY, (m) =>
          getAeoLlmResponse(
            q.prompt,
            m,
            ownedNameForSim,
            cfg,
            rivalsForRun,
            orgId,
            allowEnvKeys,
            answerStyle ?? cfg?.defaultAnswerStyle ?? undefined,
          ),
        );
        // One shared implementation with the scheduled path — this logic used to
        // exist three times and had already drifted between the copies.
        const {
          runId: newRunId,
          visibility: vis,
          previousVisibility,
        } = await persistVisibilityRun(db, {
          orgId: ctx.org.id,
          queryId: q.id,
          prompt: q.prompt,
          modelResults,
          trackedComps,
          ownedEntityId,
        });

        // Retention hook: alert owners when this query's visibility meaningfully
        // dropped vs its previous run (best-effort + idempotent per run).
        if (newRunId && vis != null) {
          const { maybeNotifyVisibilityDrop } = await import("./visibility-alerts");
          await maybeNotifyVisibilityDrop(db, {
            orgId: ctx.org.id,
            queryId: q.id,
            prompt: q.prompt,
            runId: newRunId,
            currentVisibility: vis,
            previousVisibility,
          });
        }
        return 1;
      } catch (e) {
        console.error(`[aeo:run] query ${q.id} failed (continuing batch):`, e);
        return 0;
      }
    };

    const deltas = await mapWithConcurrency(queriesToRun, QUERY_CONCURRENCY, (q) =>
      perQueryWork(q),
    );
    runsCreated = deltas.reduce((sum, d) => sum + (d || 0), 0);

    // Touch overview to ensure fresh (not needed, but)
    try {
      await getMonitorOverview(ctx);
    } catch (e) {
      console.error(e);
    }

    // Bust cache (now Redis-aware for production scale) so next dashboard loads are fresh.
    try {
      await bustDashboardCache(ctx);
    } catch (e) {
      console.error(e);
    }

    // Production revalidate: force fresh server renders for monitor + dashboard + data pages after real inserts.
    // Ensures post-run: monitor panel (via server if reloaded) + dashboard/citations/models/visibility show new runs/citations/models.
    // Combined with bustDashboardCache + client listRecent after trigger.
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/monitor`);
      revalidatePath(base);
      revalidatePath(`${base}/models`);
      revalidatePath(`${base}/citations`);
      revalidatePath(`${base}/visibility`);
      revalidatePath(`${base}/activity`);
      revalidatePath(`${base}/action-plans`);
      revalidatePath(`${base}/competitors`);
      revalidatePath(`${base}/settings/ai-models`);
      revalidatePath(`${base}/settings`);
    } catch (e) {
      console.error(e);
    }

    return {
      runsCreated,
      queriesRun: queriesToRun.length,
      totalActive: active.length,
      capped: wasCapped,
    };
  },
);

/** Convenience 1-arg runner for server form actions in pages (the wrapper expects 2).
 *  Always returns the inner result (unwraps ActionResult for callers that just need {runsCreated}).
 *  Real data insert side-effect still happens.
 */
export async function triggerRunAll(
  orgSlug: string,
  answerStyle?: "spartan" | "short" | "detailed" | "raw",
) {
  const res = await runAllActiveQueries(orgSlug, { answerStyle });
  if (res && typeof res === "object" && "ok" in res && (res as any).ok && "data" in res) {
    return (res as { data: unknown }).data;
  }
  return res;
}

/** Client-callable list of AEO queries (real persisted data). */
export const listAeoQueriesAction = orgAction(z.object({}), "aeo:read", async (_input, ctx) => {
  return listAeoQueries(ctx);
});

/** Client-callable distinct topics for this org — powers topic search/pick in the monitor add-query form. */
export const listAeoTopicsAction = orgAction(z.object({}), "aeo:read", async (_input, ctx) => {
  return listAeoTopics(ctx);
});

/* =========================
   Dedicated single-query run (06-MONITOR-JOBS): real LLM (or sim) + tx citations + detectMentionedEntities (word-boundary) + reval.
   Used by panel runSingle for per-query real data (no full swarm forced). Mirrors runAllActive inner but scoped.
   Ensures single button produces real citations/signals used by dashboard etc.
   ========================= */
const runSingleQuerySchema = z.object({
  id: z.string().min(1),
  /** User-chosen answer framing for THIS manual run (see ANSWER_STYLES).
   * Scheduled/batch runs always use the default so trends stay comparable. */
  answerStyle: z.enum(["spartan", "short", "detailed", "raw"]).optional(),
});

export const runSingleAeoQuery = orgAction(
  runSingleQuerySchema,
  "aeo:run",
  async ({ id, answerStyle }, ctx) => {
    const db = getOrgDb(ctx);
    const orgId = ctx.org.id;
    // Fixed-window rate limit (shared impl mem+upstash): 3 runs / 10min per org. Uniform with runAll + confirm. Return shape (no throw) for consistent handling.
    const RUN_RATE_KEY = `aeo:run:${orgId}`;
    if (!(await rateLimit(RUN_RATE_KEY, { limit: 3, windowMs: 10 * 60 * 1000 }))) {
      return { runsCreated: 0, rateLimited: true };
    }
    // Load exactly this query, org-scoped.
    const all = await listAeoQueries(ctx);
    const q = all.find((x: any) => x.id === id && !!x.isActive);
    if (!q) {
      return { runsCreated: 0, error: "Query not found or inactive" };
    }

    // Same fail-closed spend gate as the batch path.
    try {
      const blocked = await aeoRunBlockedReason(orgId);
      if (blocked) {
        return { runsCreated: 0, error: blocked };
      }
    } catch (e) {
      console.error("[aeo:run] budget gate unavailable — refusing to run", e);
      return {
        runsCreated: 0,
        error: "Spend limits are temporarily unavailable. Please try again shortly.",
      };
    }
    const cfg = await getAeoAiConfig(ctx);
    const keyBlocked = keyGateBlockedReason(orgId, cfg);
    if (keyBlocked) {
      return { runsCreated: 0, error: keyBlocked };
    }
    const checksRefused = await checkDailyChecks(orgId, 1, isProtectedOrg(orgId));
    if (checksRefused) {
      return { runsCreated: 0, error: checksRefused };
    }
    const allowEnvKeys = isProtectedOrg(orgId);
    let effectiveModels = await getEffectiveAeoModels(ctx);
    if (!Array.isArray(effectiveModels) || effectiveModels.length === 0) {
      effectiveModels = [...CANONICAL_AEO_MODELS];
    } else {
      effectiveModels = [...effectiveModels];
    }

    let trackedComps: Array<{
      entityId: string;
      name: string;
      isOwned: boolean;
      aliases: string[];
      website?: string | null;
      matchCaseSensitive?: boolean;
    }> = [];
    try {
      const compRows = await listAeoCompetitors(ctx);
      trackedComps = compRows.map((c) => ({
        entityId: c.entityId,
        name: c.name,
        isOwned: !!c.isOwned,
        aliases: Array.isArray(c.aliases) ? c.aliases : [],
        website: c.website ?? null,
        matchCaseSensitive: !!c.matchCaseSensitive,
      }));
    } catch (e) {
      console.error(e);
    }

    const ownedComp = trackedComps.find((c) => c.isOwned) || {
      entityId: "brand",
      name: "Your Brand",
      aliases: [] as string[],
    };
    const ownedEntityId = ownedComp.entityId;
    const ownedNameForSim = ownedComp.name;

    // Rate already enforced early (fixed-window 3/10m uniform).

    const MODEL_CONCURRENCY = 4;
    const mapWithConcurrency = async <T, R>(
      items: T[],
      limit: number,
      fn: (item: T, index: number) => Promise<R>,
    ): Promise<R[]> => {
      const results: R[] = [];
      for (let start = 0; start < items.length; start += limit) {
        const slice = items.slice(start, start + limit);
        const baseIdx = start;
        const batch = await Promise.all(slice.map((item, j) => fn(item, baseIdx + j)));
        results.push(...batch);
      }
      return results;
    };

    try {
      const rivalsForRun = trackedComps.filter((e) => !e.isOwned);
      const modelResults = await mapWithConcurrency(effectiveModels, MODEL_CONCURRENCY, (m) =>
        getAeoLlmResponse(
          q.prompt,
          m,
          ownedNameForSim,
          cfg,
          rivalsForRun,
          orgId,
          allowEnvKeys,
          answerStyle ?? cfg?.defaultAnswerStyle ?? undefined,
        ),
      );
      // One shared implementation with the scheduled path — this logic used to
      // exist three times and had already drifted between the copies.
      const {
        runId: newRunId,
        visibility: vis,
        previousVisibility,
      } = await persistVisibilityRun(db, {
        orgId: ctx.org.id,
        queryId: q.id,
        prompt: q.prompt,
        modelResults,
        trackedComps,
        ownedEntityId,
      });

      // Retention hook: alert owners on a meaningful drop (best-effort + idempotent).
      if (newRunId && vis != null) {
        const { maybeNotifyVisibilityDrop } = await import("./visibility-alerts");
        await maybeNotifyVisibilityDrop(db, {
          orgId: ctx.org.id,
          queryId: q.id,
          prompt: q.prompt,
          runId: newRunId,
          currentVisibility: vis,
          previousVisibility,
        });
      }

      // reval + bust for single too (real data flows to signals/cites/models)
      // Ensure action plans + competitors refresh (match runAll for getActionRecommendations + getBrandMentions after tx inserts of aeoCitations)
      try {
        await bustDashboardCache(ctx);
        const base = `/app/${ctx.org.slug}`;
        revalidatePath(`${base}/monitor`);
        revalidatePath(base);
        revalidatePath(`${base}/models`);
        revalidatePath(`${base}/citations`);
        revalidatePath(`${base}/visibility`);
        revalidatePath(`${base}/activity`);
        revalidatePath(`${base}/action-plans`);
        revalidatePath(`${base}/competitors`);
        revalidatePath(`${base}/settings/ai-models`);
        revalidatePath(`${base}/settings`);
      } catch (e) {
        console.error(e);
      }

      return { runsCreated: 1, queryId: q.id };
    } catch (e) {
      console.error(`[aeo:run] single query ${id} failed:`, e);
      return { runsCreated: 0, error: "run failed" };
    }
  },
);

/** Convenience for client single-run */
export async function triggerRunSingle(
  orgSlug: string,
  id: string,
  answerStyle?: "spartan" | "short" | "detailed" | "raw",
) {
  const res = await runSingleAeoQuery(orgSlug, { id, answerStyle });
  if (res && typeof res === "object" && "ok" in res && (res as any).ok && "data" in res) {
    return (res as { data: unknown }).data;
  }
  return res;
}

// runAeoMonitorRaw (and its helpers) moved to monitor-core.ts (SEC-21).
// Never re-export from this "use server" module. Jobs + tests import directly from monitor-core.
// This prevents the latent action exposure (no session check on the fn).

/* =========================
   Query management (for client panel persistence)
   ========================= */
const addQuerySchema = z.object({
  prompt: z.string().min(3).max(500), // SEC-07 + SEC-17 unbounded DoS guard
  topic: z.string().max(200).nullable().optional(), // SEC-17: length bound (DoS / bloat)
  // manual = only via Run buttons; the rest auto-run by the cron worker.
  // Omitted = inherit the workspace default scan schedule (Settings → Workspace;
  // "weekly" when unset). An explicit value is a per-query choice.
  cadence: z.enum(AEO_CADENCES).optional(),
});

export const addAeoQuery = orgAction(
  addQuerySchema,
  "aeo:write",
  async ({ prompt, topic, cadence: explicitCadence }, ctx) => {
    assertProtectedAeoWrite(ctx);
    // Scheduling is spend: a non-manual cadence bills on a cron with nobody
    // watching, so it needs the same role as pressing Run (owner/admin) —
    // members can curate prompts but not schedule them.
    if (explicitCadence && explicitCadence !== "manual") assertCan(ctx, "aeo:run");
    const orgId = ctx.org.id;
    if (!(await rateLimit(`aeo:write:${orgId}`, { limit: 30, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for AEO writes. Please wait a minute.");
    }
    const db = getOrgDb(ctx);
    // Built-in cap 25; the public showcase may tighten it (operator orgs exempt).
    const showcase = getShowcaseLimits();
    const questionCap = effectiveQuestionCap(showcase, isProtectedOrg(orgId));

    // New queries follow the workspace default unless the caller chose a cadence.
    // Members cannot schedule spend themselves, so for them an inherited default
    // only applies when it is "manual"; otherwise their queries stay manual and an
    // owner/admin can schedule them later (per query or via "apply to all").
    let cadence: AeoCadence = explicitCadence ?? (await readDefaultScanCadence(db, orgId));
    if (explicitCadence === undefined && cadence !== "manual" && !can(ctx.member.role, "aeo:run")) {
      cadence = "manual";
    }

    // Enforce max 25 queries per org (addQuery max25 per spec; run caps active slice to 25).
    // TOCTOU fixed: count + insert inside tx (SEC-29). Uses getOrgDb (Turso remote safe, never local.db).
    const inserted = await db.transaction(async (tx) => {
      const countRes = await tx
        .select({ count: count() })
        .from(aeoQueries)
        .where(eq(aeoQueries.orgId, orgId));
      const current = (countRes[0] as any)?.count ?? 0;
      if (current >= questionCap) {
        throw new UserFacingError(
          showcase.enabled && questionCap < BUILT_IN_LIMITS.questionsPerOrg
            ? showcaseMessage(
                `You can track up to ${questionCap} questions per workspace. Delete one to add another.`,
              )
            : `Maximum of ${questionCap} queries per organization. Delete unused queries to add more.`,
        );
      }

      const [ins] = await tx
        .insert(aeoQueries)
        .values({
          orgId: ctx.org.id,
          prompt,
          topic: topic ?? null,
          isActive: true,
          cadence,
        })
        .returning({
          id: aeoQueries.id,
          prompt: aeoQueries.prompt,
          topic: aeoQueries.topic,
          isActive: aeoQueries.isActive,
          cadence: aeoQueries.cadence,
          createdAt: aeoQueries.createdAt,
        });
      return ins;
    });

    try {
      await bustDashboardCache(ctx);
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/monitor`);
      revalidatePath(base);
      revalidatePath(`${base}/visibility`);
      revalidatePath(`${base}/citations`);
      revalidatePath(`${base}/activity`);
      revalidatePath(`${base}/action-plans`);
      revalidatePath(`${base}/competitors`);
      revalidatePath(`${base}/models`);
    } catch (e) {
      console.error(e);
    }
    return inserted;
  },
);

/* =========================
   AI Models Config actions (update/clear etc using orgAction)
   Centralizes AEO model selection + per-org BYOK keys.
   updateAeoAiConfig: upsert (merge) fields. clear resets keys + enabled to [] .
   All respect orgAction (aeo:write). Keep sim intact.
   ========================= */

const updateAeoAiConfigSchema = z.object({
  // SEC-07: .max(20) count + per string .max(100); also validate against allowlist (CANONICAL) as suggested.
  enabledModels: z
    .array(z.string().max(100))
    .max(20)
    .optional()
    // Preserve `undefined` (field not part of this save) — coercing it to [] made every
    // partial save (e.g. just adding a key) silently wipe the org's model selection.
    .transform((arr) =>
      arr === undefined
        ? undefined
        : arr.filter((m) => typeof m === "string" && CANONICAL_AEO_MODELS.includes(m as any)),
    ),

  openrouterKey: z.string().nullable().optional(),
  openaiKey: z.string().nullable().optional(),
  anthropicKey: z.string().nullable().optional(),
  geminiKey: z.string().nullable().optional(),
  perplexityKey: z.string().nullable().optional(),
  xaiKey: z.string().nullable().optional(),
  useOpenRouterAsPrimary: z.boolean().optional(),
  /** Workspace default answer style (applies to scheduled runs, seeds run controls). */
  defaultAnswerStyle: z.enum(["spartan", "short", "detailed", "raw"]).optional(),
});

export const updateAeoAiConfig = orgAction(
  updateAeoAiConfigSchema,
  // NOT aeo:write — that permission exists so members can curate brands and
  // prompts. Rewriting the workspace's provider credentials is owner/admin.
  "aeo:manage-keys",
  async (input, ctx) => {
    const db = getOrgDb(ctx);
    const orgId = ctx.org.id;
    const nowDateForAi = new Date();

    // Rate limit sensitive BYOK config writes (per-org) to mitigate abuse/spam.
    // Fail closed on rate exceed (429-like error surfaces to UI).
    const allowed = await rateLimit(`aeo:config:${orgId}`, { limit: 8, windowMs: 60_000 });
    if (!allowed) {
      throw new Error("Rate limit exceeded for AI config changes. Please wait a minute.");
    }

    // Production hardening: require encryption secret to store any BYOK keys.
    // Without it, keys would be lost (encrypt returns null) or throw later on decrypt.
    const isSettingAnyKey =
      input.openrouterKey !== undefined ||
      input.openaiKey !== undefined ||
      input.anthropicKey !== undefined ||
      input.geminiKey !== undefined ||
      input.perplexityKey !== undefined ||
      input.xaiKey !== undefined;
    if (isSettingAnyKey && !env.AI_KEY_ENCRYPTION_SECRET) {
      throw new Error(
        "AI_KEY_ENCRYPTION_SECRET is not configured on the server. BYOK API keys cannot be stored securely. Add a 32-byte base64 value to enable encrypted key storage.",
      );
    }

    // Upsert pattern for sqlite (no native upsert in drizzle simple; do select+insert or replace)
    const existing = await db
      .select({ orgId: aeoAiConfigs.orgId })
      .from(aeoAiConfigs)
      .where(eq(aeoAiConfigs.orgId, orgId))
      .limit(1);

    const patch: Record<string, unknown> = {
      updatedAt: nowDateForAi,
    };
    if (input.enabledModels !== undefined) {
      patch.enabledModels = input.enabledModels;
    }
    if (input.openrouterKey !== undefined) {
      patch.openrouterKey = encryptKey(input.openrouterKey || null);
    }
    if (input.openaiKey !== undefined) {
      patch.openaiKey = encryptKey(input.openaiKey || null);
    }
    if (input.anthropicKey !== undefined) {
      patch.anthropicKey = encryptKey(input.anthropicKey || null);
    }
    if (input.geminiKey !== undefined) {
      patch.geminiKey = encryptKey(input.geminiKey || null);
    }
    if (input.perplexityKey !== undefined) {
      patch.perplexityKey = encryptKey(input.perplexityKey || null);
    }
    if (input.xaiKey !== undefined) {
      patch.xaiKey = encryptKey(input.xaiKey || null);
    }
    if (input.useOpenRouterAsPrimary !== undefined) {
      patch.useOpenRouterAsPrimary = input.useOpenRouterAsPrimary;
    }

    if (existing.length > 0) {
      await db.update(aeoAiConfigs).set(patch).where(eq(aeoAiConfigs.orgId, orgId));
    } else {
      await db.insert(aeoAiConfigs).values({
        orgId,
        enabledModels: input.enabledModels ?? [],
        openrouterKey: encryptKey(input.openrouterKey ?? null),
        openaiKey: encryptKey(input.openaiKey ?? null),
        anthropicKey: encryptKey(input.anthropicKey ?? null),
        geminiKey: encryptKey(input.geminiKey ?? null),
        perplexityKey: encryptKey(input.perplexityKey ?? null),
        xaiKey: encryptKey(input.xaiKey ?? null),
        useOpenRouterAsPrimary: input.useOpenRouterAsPrimary ?? true,
        updatedAt: nowDateForAi,
      } as any);
    }

    // Persisted SEPARATELY and best-effort-diagnosed: the column arrives with
    // migration 0024, and code deploys before a human runs the migration. A
    // pre-migration save of OTHER fields must keep working; a pre-migration
    // save of the style itself gets a clear actionable error instead of a
    // generic 500.
    if (input.defaultAnswerStyle !== undefined) {
      try {
        await db
          .update(aeoAiConfigs)
          .set({ defaultAnswerStyle: input.defaultAnswerStyle })
          .where(eq(aeoAiConfigs.orgId, orgId));
      } catch (e) {
        console.error(
          "[aeo:config] defaultAnswerStyle persist failed — is migration 0024 applied?",
          e,
        );
        throw new Error(
          "Saving the default answer style requires the latest database migration. Run `pnpm db:migrate`, then try again.",
        );
      }
    }

    // Return fresh effective view (without secret keys in default response for safety)
    const fresh = await db
      .select({
        orgId: aeoAiConfigs.orgId,
        enabledModels: aeoAiConfigs.enabledModels,
        updatedAt: aeoAiConfigs.updatedAt,
      })
      .from(aeoAiConfigs)
      .where(eq(aeoAiConfigs.orgId, orgId))
      .limit(1);

    const r = fresh[0] as any;

    // Revalidate relevant surfaces so /models + /settings/ai-models + dashboard pick up fresh sanitized initial + effective
    // (client router.refresh handles current, but cross-page + RSC consistency for enterprise UX)
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/settings/ai-models`);
      revalidatePath(`${base}/models`);
      revalidatePath(base);
      revalidatePath(`${base}/monitor`);
      revalidatePath(`${base}/visibility`);
      revalidatePath(`${base}/citations`);
      revalidatePath(`${base}/action-plans`);
      revalidatePath(`${base}/competitors`);
      revalidatePath(`${base}/settings`);
    } catch (e) {
      console.error(e);
    }

    return {
      orgId,
      enabledModels: Array.isArray(r?.enabledModels) ? r.enabledModels : [],
      updatedAt: r?.updatedAt ?? nowDateForAi,
    };
  },
);

/** Clear: reset enabledModels to [], and clear any org keys (BYOK off). Keeps row or deletes. */
// Clearing the org's keys is a credential operation, same trust level as writing them.
export const clearAeoAiConfig = orgAction(z.object({}), "aeo:manage-keys", async (_input, ctx) => {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;

  // Rate limit sensitive BYOK config writes (per-org).
  const allowed = await rateLimit(`aeo:config:${orgId}`, { limit: 8, windowMs: 60_000 });
  if (!allowed) {
    throw new Error("Rate limit exceeded for AI config changes. Please wait a minute.");
  }

  await db.delete(aeoAiConfigs).where(eq(aeoAiConfigs.orgId, orgId));
  // (delete is clean; next getAeoAiConfig will be null → canonical)
  try {
    const base = `/app/${ctx.org.slug}`;
    revalidatePath(`${base}/settings/ai-models`);
    revalidatePath(`${base}/models`);
    revalidatePath(base);
    revalidatePath(`${base}/monitor`);
    revalidatePath(`${base}/visibility`);
    revalidatePath(`${base}/citations`);
    revalidatePath(`${base}/action-plans`);
    revalidatePath(`${base}/competitors`);
    revalidatePath(`${base}/settings`);
  } catch (e) {
    console.error(e);
  }
  // Return ActionResult-compatible plain data (wrapper produces {ok:true, data})
  return { orgId };
});

// (clear via clearAeoAiConfig action is the public surface; internal helpers not needed)

/* =========================
   Competitors CRUD actions (add/update/deleteAeoCompetitor)
   All real. Use orgAction + getOrgDb + orgId guard. entityId unique-per-org enforced by schema.
   On add: if website + no faviconUrl, auto-resolve via favicon util (real).
   Use names in any related (runAll already updated to load these).
   ========================= */

const addAeoCompetitorSchema = z.object({
  entityId: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .transform((v) =>
      v
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 64),
    )
    .refine((v) => v.length > 0, "entityId required (stable slug)"),
  name: z.string().trim().min(1).max(120),
  aliases: z.array(z.string().trim().min(1)).max(12).optional().default([]),
  // SEC-03: normalize bare domain -> https:// via transform + .refine(/^https?:\/\//i.test). (max per SEC-17)
  // Exact per suggested: scheme validation in Zod to block javascript: etc for stored XSS. Defense-in-depth at render too.
  website: z
    .string()
    .trim()
    .max(2048, "website URL too long")
    .optional()
    .or(z.literal(""))
    .transform((v) => {
      if (!v || v.length === 0) return undefined;
      let url = v.trim();
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      return url;
    })
    .refine((v) => !v || /^https?:\/\//i.test(v), "must be http(s)")
    .optional(),
  faviconUrl: z
    .string()
    .trim()
    .max(2048, "faviconUrl too long")
    .optional()
    .or(z.literal(""))
    .transform((v) => (v && v.length > 0 ? v.trim() : undefined))
    .optional(),
  // Exact-case matching: needed for brands whose name is also a common word
  // ("Bolt", "Lovable", "Emergent"), which otherwise match "bolt-on" etc.
  matchCaseSensitive: z.boolean().optional().default(false),
  isOwned: z.boolean().optional().default(false),
});

export const addAeoCompetitor = orgAction(
  addAeoCompetitorSchema,
  "aeo:write",
  async (input, ctx) => {
    assertProtectedAeoWrite(ctx);
    const orgId = ctx.org.id;
    if (!(await rateLimit(`aeo:write:${orgId}`, { limit: 30, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for AEO writes. Please wait a minute.");
    }
    const db = getOrgDb(ctx);
    // entityId already sanitized+validated by zod transform (stable slug for citations)
    const entityId = input.entityId;
    if (!entityId) throw new Error("Invalid entityId");

    // Duplicate guard (unique on org+entityId): return actionable error instead of raw sqlite
    const [dup] = await db
      .select({ id: aeoCompetitors.id })
      .from(aeoCompetitors)
      .where(and(eq(aeoCompetitors.orgId, orgId), eq(aeoCompetitors.entityId, entityId)))
      .limit(1);
    if (dup) {
      throw new Error(
        `A competitor with entity ID "${entityId}" already exists. Use a unique slug (e.g. acme-corp).`,
      );
    }

    // Enforce single isOwned: unset any prior owned when adding a new owned brand
    const nowUnix = Math.floor(Date.now() / 1000);
    if (input.isOwned) {
      await db
        .update(aeoCompetitors)
        .set({ isOwned: false, updatedAt: nowUnix })
        .where(and(eq(aeoCompetitors.orgId, orgId), eq(aeoCompetitors.isOwned, true)));
    }

    let favicon = input.faviconUrl && input.faviconUrl.length > 0 ? input.faviconUrl : undefined;
    const website = input.website && input.website.length > 0 ? input.website : undefined;
    if (!favicon && website) {
      // AUTO FAVICON AGENT: persist to public/favicons/ (local static) when possible, else remote.
      // Uses entityId as preferred slug for stable filename. Real download + write.
      const { persistFavicon } = await import("./lib/favicon");
      favicon = await persistFavicon(website, entityId);
    }

    const [inserted] = await db
      .insert(aeoCompetitors)
      .values({
        id: undefined as any, // let $defaultFn
        orgId,
        entityId,
        name: input.name,
        aliases: input.aliases ?? [],
        website: website ?? null,
        faviconUrl: favicon ?? null,
        isOwned: !!input.isOwned,
        matchCaseSensitive: !!input.matchCaseSensitive,
        createdAt: nowUnix,
        updatedAt: nowUnix,
      } as any)
      .returning({
        id: aeoCompetitors.id,
        orgId: aeoCompetitors.orgId,
        entityId: aeoCompetitors.entityId,
        name: aeoCompetitors.name,
        aliases: aeoCompetitors.aliases,
        website: aeoCompetitors.website,
        faviconUrl: aeoCompetitors.faviconUrl,
        isOwned: aeoCompetitors.isOwned,
        createdAt: aeoCompetitors.createdAt,
        updatedAt: aeoCompetitors.updatedAt,
      });

    if (!inserted) throw new Error("Failed to add competitor");

    // Bust cache + revalidate for real persistence visibility across dashboard preview + competitors page (prod)
    // Full reval (incl activity/action-plans that derive from enriched isOwned/mentions) for exhaustive integration.
    try {
      await bustDashboardCache(ctx);
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/competitors`);
      revalidatePath(base);
      revalidatePath(`${base}/visibility`);
      revalidatePath(`${base}/citations`);
      revalidatePath(`${base}/activity`);
      revalidatePath(`${base}/action-plans`);
    } catch (e) {
      console.error(e);
    }

    return inserted;
  },
);

const updateAeoCompetitorSchema = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(120).optional(),
  aliases: z.array(z.string().trim().min(1)).max(12).optional(),
  // SEC-03: normalize bare domain -> https:// via transform + .refine(/^https?:\/\//i.test). (max per SEC-17)
  // Three-state semantics: undefined = field untouched, null (from "") = explicit clear,
  // string = set. Collapsing "" into undefined made clearing the website impossible — the
  // UI showed a success toast while the old URL silently survived.
  website: z
    .string()
    .trim()
    .max(2048, "website URL too long")
    .optional()
    .transform((v) => {
      if (v === undefined) return undefined;
      if (v.length === 0) return null;
      let url = v;
      if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
      return url;
    })
    .refine((v) => v == null || /^https?:\/\//i.test(v), "must be http(s)"),
  faviconUrl: z
    .string()
    .trim()
    .max(2048, "faviconUrl too long")
    .optional()
    .transform((v) => (v === undefined ? undefined : v.length === 0 ? null : v)),
  matchCaseSensitive: z.boolean().optional(),
  isOwned: z.boolean().optional(),
  // entityId omitted intentionally (immutable for citation linkage)
});

export const updateAeoCompetitor = orgAction(
  updateAeoCompetitorSchema,
  "aeo:write",
  async (input, ctx) => {
    assertProtectedAeoWrite(ctx);
    const orgId = ctx.org.id;
    if (!(await rateLimit(`aeo:write:${orgId}`, { limit: 30, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for AEO writes. Please wait a minute.");
    }
    const db = getOrgDb(ctx);

    // Verify row belongs to this org (prevents silent no-op or cross-org on tampered client id; prod-grade strict scoping)
    const [exists] = await db
      .select({ id: aeoCompetitors.id })
      .from(aeoCompetitors)
      .where(and(eq(aeoCompetitors.id, input.id), eq(aeoCompetitors.orgId, orgId)))
      .limit(1);
    if (!exists) {
      throw new Error("Competitor not found.");
    }

    const nowUnix = Math.floor(Date.now() / 1000);
    const patch: Record<string, unknown> = { updatedAt: nowUnix };

    // Prefer stable entityId (used for citations linkage + consistent favicon filenames) over pk id for persist slug.
    // Fixes favicon scoping/wiring for updates (add already used entityId).
    let faviconSlugForPersist: string = input.id;
    try {
      const [cur] = await db
        .select({ entityId: aeoCompetitors.entityId })
        .from(aeoCompetitors)
        .where(and(eq(aeoCompetitors.id, input.id), eq(aeoCompetitors.orgId, orgId)))
        .limit(1);
      if (cur?.entityId) faviconSlugForPersist = cur.entityId;
    } catch (e) {
      console.error(e);
    }

    if (input.name !== undefined) patch.name = input.name;
    if (input.aliases !== undefined) patch.aliases = input.aliases;
    if (input.website !== undefined) {
      patch.website = input.website; // string = set, null = explicit clear
      // Only auto-resolve favicon on explicit website update if favicon not also supplied
      if (input.faviconUrl === undefined) {
        if (patch.website) {
          // AUTO FAVICON AGENT: try local public/favicons persist, fallback remote. Use entityId for stable slug (prod + cross-update).
          const { persistFavicon } = await import("./lib/favicon");
          const persisted = await persistFavicon(String(patch.website), faviconSlugForPersist);
          patch.faviconUrl = persisted ?? null;
        } else {
          // Website cleared → the derived favicon goes with it.
          patch.faviconUrl = null;
        }
      }
    }
    if (input.faviconUrl !== undefined) {
      patch.faviconUrl = input.faviconUrl;
    }
    if (input.isOwned !== undefined) patch.isOwned = !!input.isOwned;
    if (input.matchCaseSensitive !== undefined)
      patch.matchCaseSensitive = !!input.matchCaseSensitive;

    // Enforce at most one isOwned per org (production invariant for You vs rivals)
    if (input.isOwned === true) {
      await db
        .update(aeoCompetitors)
        .set({ isOwned: false, updatedAt: nowUnix })
        .where(
          and(
            eq(aeoCompetitors.orgId, orgId),
            eq(aeoCompetitors.isOwned, true),
            ne(aeoCompetitors.id, input.id),
          ),
        );
    }

    const [updated] = await db
      .update(aeoCompetitors)
      .set(patch)
      .where(and(eq(aeoCompetitors.id, input.id), eq(aeoCompetitors.orgId, orgId)))
      .returning({
        id: aeoCompetitors.id,
        orgId: aeoCompetitors.orgId,
        entityId: aeoCompetitors.entityId,
        name: aeoCompetitors.name,
        aliases: aeoCompetitors.aliases,
        website: aeoCompetitors.website,
        faviconUrl: aeoCompetitors.faviconUrl,
        isOwned: aeoCompetitors.isOwned,
        createdAt: aeoCompetitors.createdAt,
        updatedAt: aeoCompetitors.updatedAt,
      });

    if (!updated) throw new Error("Failed to update competitor.");

    // Changing which brand is "you" must retag stored citations too — every stat
    // (share of voice, owned rate, evidence badges) derives from aeoCitations.isOwned,
    // so without this backfill the OLD brand kept reading as "Your brand" everywhere.
    if (input.isOwned === true && updated.entityId) {
      try {
        await db
          .update(aeoCitations)
          .set({ isOwned: sql`(${aeoCitations.entityId} = ${updated.entityId})` })
          .where(eq(aeoCitations.orgId, orgId));
      } catch (e) {
        console.error("[aeo] citation ownership backfill failed", e);
      }
    }

    // Bust + reval for dashboard + list freshness after update (incl. favicon/website/isOwned/name changes)
    // Full reval (incl activity/action-plans that derive from enriched isOwned/mentions) for exhaustive integration.
    try {
      await bustDashboardCache(ctx);
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/competitors`);
      revalidatePath(base);
      revalidatePath(`${base}/visibility`);
      revalidatePath(`${base}/citations`);
      revalidatePath(`${base}/activity`);
      revalidatePath(`${base}/action-plans`);
    } catch (e) {
      console.error(e);
    }

    return updated;
  },
);

export const deleteAeoCompetitor = orgAction(
  z.object({ id: z.string().min(1) }),
  "aeo:write",
  async ({ id }, ctx) => {
    assertProtectedAeoWrite(ctx);
    const orgId = ctx.org.id;
    if (!(await rateLimit(`aeo:write:${orgId}`, { limit: 30, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for AEO writes. Please wait a minute.");
    }
    const db = getOrgDb(ctx);

    // Verify ownership before delete for truthful result (no silent success on invalid/foreign id)
    const [exists] = await db
      .select({ id: aeoCompetitors.id })
      .from(aeoCompetitors)
      .where(and(eq(aeoCompetitors.id, id), eq(aeoCompetitors.orgId, orgId)))
      .limit(1);
    if (!exists) {
      throw new Error("Competitor not found.");
    }

    const [deletedRow] = await db
      .delete(aeoCompetitors)
      .where(and(eq(aeoCompetitors.id, id), eq(aeoCompetitors.orgId, orgId)))
      .returning({ id: aeoCompetitors.id });

    // Bust + reval after delete for clean persistence in previews/lists
    // Full reval (incl activity/action-plans that derive from enriched isOwned/mentions) for exhaustive integration.
    try {
      await bustDashboardCache(ctx);
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/competitors`);
      revalidatePath(base);
      revalidatePath(`${base}/visibility`);
      revalidatePath(`${base}/citations`);
      revalidatePath(`${base}/activity`);
      revalidatePath(`${base}/action-plans`);
    } catch (e) {
      console.error(e);
    }

    return { deleted: deletedRow ? deletedRow.id : id };
  },
);

/* =========================
   Thin client wrappers (orgAction read actions for client components)
   Use from "use client" like: listAeoCompetitorsAction(orgSlug, {})
   Mirrors listAeoQueriesAction pattern.
   ========================= */
export const listAeoCompetitorsAction = orgAction(z.object({}), "aeo:read", async (_input, ctx) => {
  return listAeoCompetitors(ctx);
});

export const getAeoAiConfigAction = orgAction(z.object({}), "aeo:read", async (_input, ctx) => {
  // Central sanitize: never return actual API key *values* to client (production security).
  // Only presence booleans. Matches sanitizeAeoAiConfigForClient used by settings page.
  const full = await getAeoAiConfig(ctx);
  return sanitizeAeoAiConfigForClient(full);
});

export const getEffectiveAeoModelsAction = orgAction(
  z.object({}),
  "aeo:read",
  async (_input, ctx) => {
    return getEffectiveAeoModels(ctx);
  },
);

/* =========================
   Query management full CRUD (toggle/delete) for production monitor flow.
   Previously only add+list existed; toggle/remove were client-only (LS only) → data loss on reload + no DB sync.
   Now full: update (for isActive), delete. Real persistence. Refreshes in panel.
   ========================= */

const updateAeoQuerySchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean().optional(),
  prompt: z.string().min(3).max(500).optional(), // SEC-07 + SEC-17 length bound
  topic: z.string().max(200).nullable().optional(), // SEC-17: length bound (DoS / bloat)
  // Scheduling: manual = only via Run buttons; the rest auto-run by the cron worker.
  cadence: z.enum(AEO_CADENCES).optional(),
});

export const updateAeoQuery = orgAction(
  updateAeoQuerySchema,
  "aeo:write",
  async ({ id, isActive, prompt, topic, cadence }, ctx) => {
    assertProtectedAeoWrite(ctx);
    // Changing the schedule is a spend decision — owner/admin only (aeo:run).
    if (cadence !== undefined) assertCan(ctx, "aeo:run");
    const orgId = ctx.org.id;
    if (!(await rateLimit(`aeo:write:${orgId}`, { limit: 30, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for AEO writes. Please wait a minute.");
    }
    const db = getOrgDb(ctx);
    const patch: any = {};
    if (typeof isActive === "boolean") patch.isActive = isActive;
    if (prompt !== undefined) patch.prompt = prompt;
    if (topic !== undefined) patch.topic = topic ?? null;
    if (cadence !== undefined) patch.cadence = cadence;
    if (Object.keys(patch).length === 0) return null;

    const [updated] = await db
      .update(aeoQueries)
      .set(patch)
      .where(and(eq(aeoQueries.id, id), eq(aeoQueries.orgId, orgId)))
      .returning({
        id: aeoQueries.id,
        prompt: aeoQueries.prompt,
        topic: aeoQueries.topic,
        isActive: aeoQueries.isActive,
        cadence: aeoQueries.cadence,
        createdAt: aeoQueries.createdAt,
      });
    try {
      await bustDashboardCache(ctx);
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/monitor`);
      revalidatePath(base);
      revalidatePath(`${base}/visibility`);
      revalidatePath(`${base}/citations`);
      revalidatePath(`${base}/activity`);
      revalidatePath(`${base}/action-plans`);
      revalidatePath(`${base}/competitors`);
      revalidatePath(`${base}/models`);
    } catch (e) {
      console.error(e);
    }
    return updated ?? null;
  },
);

export const deleteAeoQuery = orgAction(
  z.object({ id: z.string().min(1) }),
  "aeo:write",
  async ({ id }, ctx) => {
    assertProtectedAeoWrite(ctx);
    const orgId = ctx.org.id;
    if (!(await rateLimit(`aeo:write:${orgId}`, { limit: 30, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for AEO writes. Please wait a minute.");
    }
    const db = getOrgDb(ctx);
    // Delete dependents first to avoid orphans (per security/db audit). Use tx for atomicity.
    await db.transaction(async (tx) => {
      await tx
        .delete(aeoCitations)
        .where(and(eq(aeoCitations.queryId, id), eq(aeoCitations.orgId, orgId)));
      // Delete llm_responses via runs for this query
      const runs = await tx
        .select({ id: aeoVisibilityRuns.id })
        .from(aeoVisibilityRuns)
        .where(and(eq(aeoVisibilityRuns.queryId, id), eq(aeoVisibilityRuns.orgId, orgId)));
      if (runs.length) {
        const runIds = runs.map((r) => r.id);
        await tx
          .delete(aeoLlmResponses)
          .where(and(inArray(aeoLlmResponses.runId, runIds), eq(aeoLlmResponses.orgId, orgId)));
        await tx
          .delete(aeoVisibilityRuns)
          .where(and(eq(aeoVisibilityRuns.queryId, id), eq(aeoVisibilityRuns.orgId, orgId)));
      }
      await tx.delete(aeoQueries).where(and(eq(aeoQueries.id, id), eq(aeoQueries.orgId, orgId)));
    });
    try {
      await bustDashboardCache(ctx);
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/monitor`);
      revalidatePath(base);
      revalidatePath(`${base}/visibility`);
      revalidatePath(`${base}/citations`);
      revalidatePath(`${base}/activity`);
      revalidatePath(`${base}/action-plans`);
      revalidatePath(`${base}/competitors`);
      revalidatePath(`${base}/models`);
    } catch (e) {
      console.error(e);
    }
    return { deleted: id };
  },
);

/** Expose recent model runs (from aeoLlmResponses + runs) to client for syncing /monitor panel viz with *real* post-run data. */
export const listRecentModelRunsAction = orgAction(
  z.object({ limit: z.number().int().min(1).max(50).optional() }),
  "aeo:read",
  async (input, ctx) => {
    // 30 covers a full Run All on the 25-query cap, so every query's latest run is present
    // (the old fixed limit of 5 made most queries look never-run after a batch run).
    return getModelChartRuns(ctx, input.limit ?? 30);
  },
);
