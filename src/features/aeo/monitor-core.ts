/**
 * Internal core for AEO monitor runs (raw + LLM swarm).
 * IMPORTANT: NO "use server" directive â€” keeps runAeoMonitorRaw internal-only (SEC-21).
 * Imported by jobs runner and (via re-exports/imports) by actions for runAll/runSingle.
 * Do not expose any fn from here as a server action.
 * Uses passed db (org-scoped callers use getOrgDb before or control for jobs).
 */

import { createAnthropic } from "@ai-sdk/anthropic";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { generateText } from "ai";
import { desc, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { env } from "@/lib/config/env";
import type { Db } from "@/lib/db/client";
import { aeoRunBlockedReason, recordUsage } from "@/lib/ai/usage"; // fail-closed spend gate + metering for the raw monitor path
import { isProtectedOrg, keyGateBlockedReason } from "./lib/demo-orgs";
import {
  failedRoute,
  NO_KEY_REASON,
  NO_ROUTE_REASON,
  providerErrorStatus,
  sanitizeProviderError,
  simulatorOptIn,
  skippedRoute,
} from "./lib/engine-outcome";
import { persistVisibilityRun } from "./persist-run";
import { aeoAiConfigs, aeoCompetitors, aeoQueries, aeoVisibilityRuns } from "@/lib/db/schema";
import { decryptKey } from "@/lib/security/encrypt";
import { bustDashboardCache, CANONICAL_AEO_MODELS } from "./queries";
import {
  ANSWER_STYLES,
  type AnswerStyle,
  CADENCE_INTERVAL_MS,
  DEFAULT_ANSWER_STYLE,
  simulateLlmResponse,
} from "./lib/constants";

/**
 * Below this, a model answer is a truncation rather than a real response.
 * Measured against the live engine set: healthy answers run 99+ characters,
 * while a truncated reasoning-model reply comes back at 8-40.
 */
const MIN_USABLE_ANSWER_CHARS = 40;

/**
 * Answers are stored WHOLE — no cap.
 *
 * The stored answer is the raw material for everything downstream: detection
 * re-runs when a competitor is added (scripts/backfill-citations.ts), evidence
 * snippets, and any future extraction pass. Truncation is irreversible, and it
 * already cost us once: a 280-character cap was clipping 55% of answers and had
 * silently deleted 11 citations by cutting whatever was named 4th or 5th in a
 * ranked list.
 *
 * The cost of keeping them is trivial — a few KB per answer in a TEXT column —
 * against permanently losing data we paid a provider to generate.
 */
// Pure detection lives in lib/detect so the run writer can use it without a
// circular import; re-exported here so existing importers keep one entry point.
export { computeVisibility, detectMentionedEntities, termAppearsIn } from "./lib/detect";

/**
 * No real answer was obtained for this engine.
 *
 * Production NEVER stores simulator output here: the engine is recorded as
 * failed (provider error) or skipped (no usable key / route), with a short
 * sanitized reason, and excluded from scores. The simulator is kept only for
 * explicit local-dev opt-in (AEO_SIMULATOR_ENABLED=true outside production)
 * and for tests / seed scripts that call simulateLlmResponse directly.
 */
function unavailableEngineResult(
  kind: "failed" | "skipped",
  reason: string,
  prompt: string,
  model: string,
  ownedName: string,
  rivals: Array<{ entityId: string; name: string; aliases?: string[] }>,
) {
  if (simulatorOptIn()) {
    return { ...simulateLlmResponse(prompt, model, ownedName, rivals), outcome: "sample" as const };
  }
  const label = kind === "failed" ? "Engine failed" : "Skipped";
  return {
    model,
    mention: false,
    snippet: `${label}: ${reason}`,
    latencyMs: 0,
    simulated: false,
    outcome: kind,
    providerRoute: kind === "failed" ? failedRoute(reason) : skippedRoute(reason),
  };
}

/**
 * Attempt REAL LLM call for AEO visibility run using BYOK (per-org) keys or env fallbacks.
 * (See actions.ts for full routing/BYOK audit notes.)
 */
export async function getAeoLlmResponse(
  prompt: string,
  model: string,
  ownedName: string,
  cfg: Awaited<ReturnType<typeof import("./queries").getAeoAiConfig>>,
  _rivals: Array<{ entityId: string; name: string; aliases?: string[] }> = [],
  orgIdForUsage?: string, // SEC-07: for post-generate recordUsage (control-plane path)
  /**
   * Whether this workspace may fall back to the platform's own provider keys.
   * False for demo sandboxes — otherwise a visitor's run silently bills us.
   * The run paths refuse earlier with a clear message; this is the backstop so
   * no future caller can reintroduce the fallback by accident.
   */
  allowEnvKeys = true,
  /** User-chosen framing (see ANSWER_STYLES). Default preserves the historical
   * concise probe so scheduled/batch trend data stays comparable. */
  answerStyle: AnswerStyle = DEFAULT_ANSWER_STYLE,
): Promise<{
  model: string;
  mention: boolean;
  snippet: string;
  latencyMs: number;
  simulated: boolean;
  /** "failed" / "skipped" when no real answer was obtained (see lib/engine-outcome). */
  outcome?: "answered" | "sample" | "failed" | "skipped";
  /** What the provider says it ran — the resolved route, not our label. */
  providerModel?: string;
  /** How it was called: "openrouter" or "direct:<provider>". */
  providerRoute?: string;
}> {
  const envKey = allowEnvKeys
    ? env.OPENROUTER_API_KEY ||
      env.OPENAI_API_KEY ||
      env.ANTHROPIC_API_KEY ||
      env.GEMINI_API_KEY ||
      env.PERPLEXITY_API_KEY ||
      env.XAI_API_KEY
    : undefined;

  const hasAnyKey = !!(
    cfg?.openrouterKey ||
    cfg?.openaiKey ||
    cfg?.anthropicKey ||
    cfg?.geminiKey ||
    cfg?.perplexityKey ||
    cfg?.xaiKey ||
    envKey
  );

  if (!hasAnyKey) {
    console.warn(
      `[AEO] no AI provider key available for engine ${model} — recording the engine as skipped (${NO_KEY_REASON}).`,
    );
    return unavailableEngineResult("skipped", NO_KEY_REASON, prompt, model, ownedName, _rivals);
  }

  let providerRouteForLog = "unresolved";
  try {
    const start = Date.now();
    const l = model.toLowerCase();

    let targetProvider: "openai" | "anthropic" | "google" | "perplexity" | "xai" | "openrouter" =
      "openrouter";
    let modelId = model;

    // Provider routing for the canonical 2026 model set (see CANONICAL_AEO_MODELS).
    // Direct ids are best-effort (used only when a per-provider key is set and
    // useOpenRouterAsPrimary is off); the primary path is OpenRouter slugs below.
    if (l.includes("claude")) {
      targetProvider = "anthropic";
      modelId = "claude-sonnet-4-6";
    } else if (l.includes("gpt")) {
      targetProvider = "openai";
      modelId = l.startsWith("gpt-") ? model : "gpt-5.5";
    } else if (l.includes("gemini")) {
      targetProvider = "google";
      modelId = "gemini-3.5-flash";
    } else if (l.includes("perplexity") || l.includes("sonar")) {
      targetProvider = "perplexity";
      modelId = l.includes("pro") ? "sonar-pro" : "sonar";
    } else if (l.includes("grok")) {
      targetProvider = "xai";
      modelId = "grok-4.3";
    } else if (l.includes("/") || l.includes(":")) {
      targetProvider = "openrouter";
      modelId = model;
    } else {
      targetProvider = "openrouter";
      modelId = model;
    }

    // env.* only when this workspace is allowed to use the platform's keys.
    const orKey = cfg?.openrouterKey || (allowEnvKeys ? env.OPENROUTER_API_KEY : undefined);
    const anthKey = cfg?.anthropicKey || (allowEnvKeys ? env.ANTHROPIC_API_KEY : undefined);
    const openaiKey = cfg?.openaiKey || (allowEnvKeys ? env.OPENAI_API_KEY : undefined);
    const geminiKey = cfg?.geminiKey || (allowEnvKeys ? env.GEMINI_API_KEY : undefined);
    const perplexityKey = cfg?.perplexityKey || (allowEnvKeys ? env.PERPLEXITY_API_KEY : undefined);
    const xaiKey = cfg?.xaiKey || (allowEnvKeys ? env.XAI_API_KEY : undefined);

    let llm: any;
    // Recorded with every answer: a user choosing between one OpenRouter key
    // and their own provider keys cannot otherwise tell which path ran.
    let providerRoute = "unknown";

    const hasOr = !!orKey;
    const useOpenRouterAsPrimary = cfg?.useOpenRouterAsPrimary ?? true;

    // Slugs verified against the live OpenRouter catalog 2026-07-03. If one of these
    // 404s ("No endpoints found"), the call falls back to the simulator and the row
    // is labeled sample data â€” check the catalog and update BOTH maps together.
    function getOpenRouterSlug(target: typeof targetProvider, mid: string, raw: string): string {
      if (target === "anthropic") return "anthropic/claude-sonnet-4.6";
      if (target === "openai") return mid.startsWith("gpt-") ? `openai/${mid}` : "openai/gpt-5.5";
      if (target === "google") return "google/gemini-3.5-flash";
      if (target === "perplexity")
        return mid.includes("pro") ? "perplexity/sonar-pro" : "perplexity/sonar";
      if (target === "xai") return "x-ai/grok-4.3";
      return raw;
    }

    if (useOpenRouterAsPrimary && hasOr) {
      const orouter = createOpenRouter({ apiKey: orKey! });
      const orSlug = getOpenRouterSlug(targetProvider, modelId, model);
      llm = orouter(orSlug);
      providerRoute = "openrouter";
    } else if (targetProvider === "anthropic" && anthKey) {
      const anth = createAnthropic({ apiKey: anthKey });
      llm = anth(modelId as any);
      providerRoute = "direct:anthropic";
    } else if (targetProvider === "openai" && openaiKey) {
      const openai = createOpenAI({ apiKey: openaiKey });
      llm = openai(modelId as any);
      providerRoute = "direct:openai";
    } else if (targetProvider === "google" && geminiKey) {
      const google = createGoogleGenerativeAI({ apiKey: geminiKey });
      llm = google(modelId as any);
      providerRoute = "direct:google";
    } else if (targetProvider === "perplexity" && perplexityKey) {
      const perplexity = createOpenAI({
        apiKey: perplexityKey,
        baseURL: "https://api.perplexity.ai",
      });
      llm = perplexity(modelId as any);
      providerRoute = "direct:perplexity";
    } else if (targetProvider === "xai" && xaiKey) {
      const xai = createOpenAI({ apiKey: xaiKey, baseURL: "https://api.x.ai/v1" });
      llm = xai(modelId as any);
      providerRoute = "direct:xai";
    } else if (hasOr) {
      const orouter = createOpenRouter({ apiKey: orKey! });
      const orSlug = getOpenRouterSlug(targetProvider, modelId, model);
      llm = orouter(orSlug);
      providerRoute = "openrouter";
    } else {
      console.warn(
        `[AEO] no usable provider route for engine ${model} — recording the engine as skipped.`,
      );
      return unavailableEngineResult("skipped", NO_ROUTE_REASON, prompt, model, ownedName, _rivals);
    }

    providerRouteForLog = providerRoute;
    const result = await generateText({
      model: llm,
      // Length is steered by the (user-visible) style instruction, never by a
      // token budget — the framing is shown verbatim in the run UI. `raw`
      // sends the tracked prompt exactly as written, no framing at all.
      prompt: ANSWER_STYLES[answerStyle] ? `${ANSWER_STYLES[answerStyle]} ${prompt}` : prompt,
      temperature: 0.3,
      // Runaway ceiling ONLY, not a length control: a concise answer stops at
      // ~60 tokens and costs the same either way. High enough that even a
      // 'detailed' answer from a reasoning model never hits it — hitting it is
      // logged below as a failed measurement.
      maxOutputTokens: 4096,
    });

    const raw = (result.text || "").trim();
    const snippet = raw;

    // The provider tells us directly when the token cap cut the answer off.
    // Worth surfacing loudly: a truncated answer is indistinguishable from a
    // real one downstream, so it silently scores as "this engine did not
    // mention you" and understates coverage. Two separate caps (280 chars, then
    // 128 tokens) corrupted this dataset before anyone noticed — this is the
    // check that makes the next one visible on the first run instead.
    // Provenance. The `model` column stores OUR label; this is what the provider
    // says it actually ran. Without it there is no way to answer "is this really
    // Claude?" from the data — only by trusting the slug mapping above.
    const servedBy = result.response?.modelId;
    if (servedBy && !servedBy.toLowerCase().includes(modelId.toLowerCase().split("-")[0] ?? "")) {
      console.warn(
        `[aeo:run] requested "${model}" but the provider reports it served "${servedBy}" — ` +
          `check the OpenRouter slug mapping before trusting this row.`,
      );
    }

    if (result.finishReason === "length") {
      console.error(
        `[aeo:run] ${model} hit the output token cap (maxOutputTokens) — the answer is cut off ` +
          `and will read as a non-mention. Raise the cap; do not trust this engine's rate until fixed.`,
      );
    }

    // A generation this short is a failed measurement, not an answer that
    // happens to omit the brand. Counting it as a non-mention understates the
    // engine's coverage, so make it visible rather than letting it rot into the
    // numbers unnoticed.
    if (raw.length > 0 && raw.length < MIN_USABLE_ANSWER_CHARS) {
      console.error(
        `[aeo:run] ${model} returned an unusably short answer (${raw.length} chars) — ` +
          `treating as a non-mention, but this is likely a truncation, not a finding: ${JSON.stringify(raw)}`,
      );
    }
    const mention =
      !!ownedName &&
      new RegExp(
        `(?:^|[^a-z0-9])${ownedName.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|[^a-z0-9])`,
        "i",
      ).test(snippet);
    const latencyMs = Date.now() - start;

    // SEC-07: record usage for AEO after real generateText (even BYOK path). Estimate if usage not present.
    if (orgIdForUsage) {
      try {
        const tokensIn = (result as any).usage?.inputTokens ?? (prompt.length / 4) | 0;
        const tokensOut = (result as any).usage?.outputTokens ?? (snippet.length / 4) | 0;
        await recordUsage({
          orgId: orgIdForUsage,
          provider: "openrouter", // or derive; billing tolerant
          model,
          kind: "aeo.visibility",
          tokensIn,
          tokensOut,
          costCents: 0,
        });
      } catch (e) {
        // Non-fatal by design: the provider call already happened, so refusing
        // now would cost the spend AND the result. But never silent — the daily
        // budget caps are computed from usage_events, so every dropped write
        // quietly raises the real ceiling.
        console.error("[aeo:usage] recordUsage failed — budget accounting is under-counting", e);
      }
    }

    return {
      model,
      mention,
      snippet: snippet || "No clear recommendation in response.",
      latencyMs,
      simulated: false,
      outcome: "answered" as const,
      providerModel: servedBy ?? undefined,
      providerRoute,
    };
  } catch (err) {
    const reason = sanitizeProviderError(err);
    const status = providerErrorStatus(err);
    console.error(
      `[AEO] generateText failed for engine "${model}" via ${providerRouteForLog}` +
        `${status != null ? ` (HTTP ${status})` : ""}: ${reason} — recording this engine as failed; no simulator answer is stored.`,
    );
    return unavailableEngineResult("failed", reason, prompt, model, ownedName, _rivals);
  }
}

/**
 * Raw org-powered runner for trusted contexts (jobs runner, internal monitoring).
 * SEC-21: Lives in non-"use server" module. Never callable as a client action.
 * Bypasses orgAction/getAppContext. Uses *passed* db + org for all ops.
 */
export async function runAeoMonitorRaw(
  db: Db,
  org: { id: string; slug: string },
  opts?: {
    /** True for cron-scheduled runs: manual-cadence queries are skipped (they run only via the Run buttons). */
    scheduledOnly?: boolean;
  },
) {
  // db passed in (from job runner control db, or test); aeo tables org-scoped by WHERE orgId.
  // For ctx paths, callers use getOrgDb(ctx) before querying aeo (ensures Turso per-org future compat; never assume local.db)
  // See jobs.ts (raw path), no "use server" export here (SEC-21).
  const orgId = org.id;
  const slug = org.slug;
  const fakeCtx = { org: { id: orgId, slug } } as const;
  // SEC-07/SEC-06: for org-scoped aeo tables here use passed db (from job runner, == getOrgDb in v1 seam).
  // Always control db for orgBudgetStatus/recordUsage. (ensures remote Turso compat; no local.db hardcode).

  let active: any[] = [];
  try {
    const rows = await db
      .select()
      .from(aeoQueries)
      .where(eq(aeoQueries.orgId, orgId))
      .orderBy(desc(aeoQueries.createdAt))
      .limit(50);
    active = rows.filter(
      (q: any) => !!q.isActive && (!opts?.scheduledOnly || q.cadence !== "manual"),
    );

    // Per-QUERY due-ness. Org-level due-ness (getOrgsDueForVisibilityRun) uses
    // the MINIMUM interval across the org's queries, so without this check a
    // weekly query in an org that also has a daily one would run daily — the
    // per-query cadence setting would be cosmetic, and spend 7× the promise.
    if (opts?.scheduledOnly && active.length > 0) {
      const lastByQuery = await db
        .select({
          queryId: aeoVisibilityRuns.queryId,
          last: sql<number | null>`max(${aeoVisibilityRuns.completedAt})`.as("last"),
        })
        .from(aeoVisibilityRuns)
        .where(eq(aeoVisibilityRuns.orgId, orgId))
        .groupBy(aeoVisibilityRuns.queryId);
      const lastMap = new Map<string, number>();
      for (const r of lastByQuery as Array<{ queryId: string | null; last: number | null }>) {
        if (r.queryId && r.last != null) lastMap.set(r.queryId, Number(r.last));
      }
      const nowMs = Date.now();
      active = active.filter((q: any) => {
        const interval = CADENCE_INTERVAL_MS[q.cadence as keyof typeof CADENCE_INTERVAL_MS];
        if (!interval) return false; // unknown cadence: fail-safe, no spend
        const lastSec = lastMap.get(q.id);
        return lastSec === undefined || nowMs - lastSec * 1000 >= interval;
      });
    }
  } catch (e) {
    if (env.NODE_ENV !== "production") {
      console.warn("[aeo raw] list queries error (returning [])", e);
    }
    active = [];
  }

  if (active.length === 0) return { runsCreated: 0 };

  // Fail-closed spend gate for the scheduled/raw path. This one matters most:
  // it runs unattended on a cron, so a gate that fell through on error could
  // bill continuously with nobody watching.
  try {
    // Uses the db the caller handed us — the jobs runner passes the control db,
    // which is where usage_events lives, and it keeps the gate testable.
    const blocked = await aeoRunBlockedReason(orgId, db);
    if (blocked) {
      return { runsCreated: 0, budgetExceeded: true };
    }
  } catch (e) {
    console.error("[aeo:run] budget gate unavailable — refusing scheduled run", e);
    return { runsCreated: 0, budgetExceeded: true };
  }

  // Scheduled runs obey the same BYOK rule as manual ones: a sandbox whose
  // owner removed their key must stop billing us, not fall back to env keys.
  const allowEnvKeys = isProtectedOrg(orgId);

  let cfg: Awaited<ReturnType<typeof import("./queries").getAeoAiConfig>> = null;
  let eff: string[] = [];
  try {
    const rows = await db
      .select({
        orgId: aeoAiConfigs.orgId,
        enabledModels: aeoAiConfigs.enabledModels,
        openrouterKey: aeoAiConfigs.openrouterKey,
        openaiKey: aeoAiConfigs.openaiKey,
        anthropicKey: aeoAiConfigs.anthropicKey,
        geminiKey: aeoAiConfigs.geminiKey,
        perplexityKey: aeoAiConfigs.perplexityKey,
        xaiKey: aeoAiConfigs.xaiKey,
        useOpenRouterAsPrimary: sql<number>`coalesce(${aeoAiConfigs.useOpenRouterAsPrimary}, 1)`.as(
          "useOpenRouterAsPrimary",
        ),
        updatedAt: aeoAiConfigs.updatedAt,
      })
      .from(aeoAiConfigs)
      .where(eq(aeoAiConfigs.orgId, orgId))
      .limit(1);
    const r = rows[0] as any;
    if (r) {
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
      cfg = {
        orgId: String(r.orgId),
        enabledModels: enabled,
        openrouterKey: decryptKey(r.openrouterKey) ?? null,
        openaiKey: decryptKey(r.openaiKey) ?? null,
        anthropicKey: decryptKey(r.anthropicKey) ?? null,
        geminiKey: decryptKey(r.geminiKey) ?? null,
        perplexityKey: decryptKey(r.perplexityKey) ?? null,
        xaiKey: decryptKey(r.xaiKey) ?? null,
        useOpenRouterAsPrimary:
          r.useOpenRouterAsPrimary !== undefined ? !!r.useOpenRouterAsPrimary : true,
        updatedAt,
      } as any;
    }
  } catch {} // SEC-30: best-effort ai-config load in raw; default CANONICAL; uses passed db (getOrgDb seam from caller); Turso remote.

  // Workspace default answer style (Settings → AI accounts). Read separately and
  // best-effort, like getAeoAiConfig: the column arrived with migration 0024, and
  // a missing column must not drop the keys/models loaded above. Without this
  // read, scheduled runs always fell back to "short" whatever the saved default.
  if (cfg) {
    try {
      const [styleRow] = await db
        .select({ v: aeoAiConfigs.defaultAnswerStyle })
        .from(aeoAiConfigs)
        .where(eq(aeoAiConfigs.orgId, orgId))
        .limit(1);
      const v = styleRow?.v;
      (cfg as { defaultAnswerStyle?: string | null }).defaultAnswerStyle =
        v === "spartan" || v === "short" || v === "detailed" || v === "raw" ? v : null;
    } catch {
      /* column not migrated yet — scheduled runs use the default style */
    }
  }

  // Same BYOK rule as the interactive paths. A scheduled sandbox run with no
  // key of its own stops here instead of quietly spending the platform's.
  if (keyGateBlockedReason(orgId, cfg)) {
    return { runsCreated: 0 };
  }

  eff =
    cfg && Array.isArray(cfg.enabledModels) && cfg.enabledModels.length > 0
      ? [...cfg.enabledModels]
      : [...CANONICAL_AEO_MODELS];
  if (!Array.isArray(eff) || eff.length === 0) eff = [...CANONICAL_AEO_MODELS];

  let tcomps: any[] = [];
  try {
    const rs = await db.select().from(aeoCompetitors).where(eq(aeoCompetitors.orgId, orgId));
    tcomps = (rs as any[]).map((c: any) => ({
      entityId: c.entityId,
      name: c.name,
      isOwned: !!c.isOwned,
      aliases: Array.isArray(c.aliases) ? c.aliases : [],
      // Carried for citation-URL attribution and case-aware detection.
      website: c.website ?? null,
      matchCaseSensitive: !!c.matchCaseSensitive,
    }));
  } catch {} // SEC-30: best-effort competitors load in raw run (for mention detect); passed db ~getOrgDb; Turso compat.

  const ownedE = (tcomps.find((c: any) => c.isOwned) || { entityId: "brand", name: "Your Brand" })
    .entityId;
  const ownedN = (tcomps.find((c: any) => c.isOwned) || { name: "Your Brand" }).name;
  const rivs = tcomps.filter((e: any) => !e.isOwned);

  const MODEL_CONCURRENCY = 4;
  const QUERY_CONCURRENCY = 1;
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

  const perRawQuery = async (qq: any): Promise<number> => {
    try {
      const midBlocked = await aeoRunBlockedReason(orgId, db);
      if (midBlocked) return 0;
      const mres = await mapWithConcurrency(eff, MODEL_CONCURRENCY, (m: string) =>
        // Scheduled runs use the workspace's persisted default style.
        getAeoLlmResponse(
          qq.prompt,
          m,
          ownedN,
          cfg,
          rivs,
          org.id,
          allowEnvKeys,
          cfg?.defaultAnswerStyle ?? DEFAULT_ANSWER_STYLE,
        ),
      );
      // One shared implementation with both interactive paths — this used to be
      // a third copy of the same detect-and-insert logic.
      const {
        runId: newRunId,
        visibility: v,
        previousVisibility,
      } = await persistVisibilityRun(db, {
        orgId,
        queryId: qq.id,
        prompt: qq.prompt,
        modelResults: mres,
        trackedComps: tcomps,
        ownedEntityId: ownedE,
      });

      // Retention hook: alert owners on a meaningful drop (best-effort + idempotent).
      // This is the path scheduled (cron) runs take â€” the alert is what brings
      // users back when a daily check finds their visibility slipping.
      if (newRunId && v != null) {
        const { maybeNotifyVisibilityDrop } = await import("./visibility-alerts");
        await maybeNotifyVisibilityDrop(db, {
          orgId,
          queryId: qq.id,
          prompt: qq.prompt,
          runId: newRunId,
          currentVisibility: v,
          previousVisibility,
        });
      }
      return 1;
    } catch (e) {
      console.error(`[aeo:run:raw] query ${qq.id} failed (continuing):`, e);
      return 0;
    }
  };

  const deltas = await mapWithConcurrency(active.slice(0, 8), QUERY_CONCURRENCY, (qq) =>
    perRawQuery(qq),
  );
  const created = deltas.reduce((s, d) => s + (d || 0), 0);

  try {
    await bustDashboardCache(fakeCtx as any);
  } catch {} // SEC-30: best-effort reval bust post-run (raw path); Turso remote.
  try {
    const b = `/app/${slug}`;
    revalidatePath(`${b}/monitor`);
    revalidatePath(b);
    revalidatePath(`${b}/citations`);
    revalidatePath(`${b}/models`);
    revalidatePath(`${b}/visibility`);
    revalidatePath(`${b}/activity`);
    revalidatePath(`${b}/action-plans`);
    revalidatePath(`${b}/competitors`);
    revalidatePath(`${b}/settings/ai-models`);
    revalidatePath(`${b}/settings`);
  } catch {} // SEC-30: best-effort revalidate post raw run (non fatal); Turso safe, no local.db.
  return { runsCreated: created };
}
