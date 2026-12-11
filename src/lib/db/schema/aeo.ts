import { createId } from "@paralleldrive/cuid2";
import { sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

import { organization } from "./auth";

// SEC-27: all orgId FKs use .references(organization.id, { onDelete: "cascade" })
// Ensures hard-delete of org cascades to aeo_* tables (Turso/libSQL sqlite compatible).
// 6 tables: aeoQueries, aeoVisibilityRuns, aeoLlmResponses, aeoCitations, aeoAiConfigs, aeoCompetitors.

export const aeoQueries = sqliteTable(
  "aeo_queries",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    prompt: text().notNull(),
    topic: text(),
    isActive: integer({ mode: "boolean" }).notNull().default(true),
    cadence: text().notNull().default("manual"),
    createdAt: integer().notNull().default(sql`(unixepoch())`),
  },
  (t) => ({
    orgCreatedIdx: index("aeo_q_org_created_idx").on(t.orgId, t.createdAt),
    orgActiveIdx: index("aeo_q_org_active_idx").on(t.orgId, t.isActive),
  }),
);

export const aeoVisibilityRuns = sqliteTable(
  "aeo_visibility_runs",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    queryId: text().notNull(),
    prompt: text().notNull(),
    status: text().notNull().default("done"),
    avgVisibility: real(),
    completedAt: integer(),
  },
  (t) => ({
    orgCompletedIdx: index("aeo_run_org_completed_idx").on(t.orgId, t.completedAt),
    orgQueryIdx: index("aeo_run_org_query_idx").on(t.orgId, t.queryId),
    // Additional index for perf: common filter on org + recent completed + query for monitor lists / chart joins (avoids table scan at Ahrefs scale).
    orgCompletedQueryIdx: index("aeo_run_org_completed_query_idx").on(
      t.orgId,
      t.completedAt,
      t.queryId,
    ),
  }),
);

export const aeoLlmResponses = sqliteTable(
  "aeo_llm_responses",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    runId: text().notNull(),
    model: text().notNull(),
    mention: integer({ mode: "boolean" }).notNull().default(false),
    responseText: text().notNull(),
    latencyMs: integer(),
    // True when this response came from simulateLlmResponse (no provider key / call failed),
    // so the UI can label sample data instead of presenting it as a real LLM answer.
    simulated: integer({ mode: "boolean" }).notNull().default(false),
    /**
     * The model the PROVIDER says it actually ran, e.g. "anthropic/claude-sonnet-4.6".
     *
     * `model` above is our own label; this is the resolved route. Without it a
     * user cannot verify which engine produced an answer — they can only trust
     * a hardcoded slug map they never see, which defeats the point of letting
     * them choose models at all.
     */
    providerModel: text(),
    /**
     * How the call was routed: "openrouter" or "direct:<provider>".
     *
     * Same reason as providerModel — a user choosing between "one OpenRouter
     * key" and "my own provider keys" cannot verify which path a given answer
     * actually took unless it is recorded. Nullable: rows written before this
     * column existed have no route to report, and guessing one would be worse
     * than showing nothing.
     */
    providerRoute: text(),
  },
  (t) => ({
    orgRunIdx: index("aeo_llm_org_run_idx").on(t.orgId, t.runId),
    runModelIdx: index("aeo_llm_run_model_idx").on(t.runId, t.model),
    orgModelIdx: index("aeo_llm_org_model_idx").on(t.orgId, t.model),
  }),
);

/**
 * Citations table for AEO visibility tracking.
 * Records specific brand/entity mentions or citations found in LLM answers.
 * Enables "owned vs missing" analysis: rows where isOwned=true are your brand's citations;
 * competitor rows (other entityId) represent share taken by rivals; absence of rows for a response implies "missing".
 * Used to drive real share-of-voice (stacked) and ranked brand mentions in Visibility.
 */
export const aeoCitations = sqliteTable(
  "aeo_citations",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    runId: text().notNull(),
    queryId: text(),
    model: text().notNull(),
    /** Brand / competitor key e.g. "acme", "globex" matching entity ids in UI. */
    entityId: text().notNull(),
    /** True when this citation belongs to the org's own brand (owned citation). */
    isOwned: integer({ mode: "boolean" }).notNull().default(false),
    citationUrl: text(),
    snippet: text(),
    createdAt: integer().notNull().default(sql`(unixepoch())`),
  },
  (t) => ({
    orgIdx: index("aeo_cit_org_idx").on(t.orgId),
    runIdx: index("aeo_cit_run_idx").on(t.runId),
    entityIdx: index("aeo_cit_entity_idx").on(t.entityId),
    /** Critical for time-window aggregates (getVisibilityShare, getBrandMentions, fetchActivityTrend etc) */
    orgCreatedIdx: index("aeo_cit_org_created_idx").on(t.orgId, t.createdAt),
    /** Fast per-run citation lookup + org filter */
    orgRunCreatedIdx: index("aeo_cit_org_run_created_idx").on(t.orgId, t.runId, t.createdAt),
  }),
);

/**
 * Per-org AI models configuration for AEO swarms / visibility runs.
 * Keys are stored *encrypted at rest* using AES-256-GCM (lib/security/encrypt.ts + AI_KEY_ENCRYPTION_SECRET).
 * - All writes go through updateAeoAiConfig (orgAction) which calls encryptKey.
 * - Decrypt *only* server-side in getAeoAiConfig for run execution (BYOK > env fallback).
 * - Supports rotation via optional AI_KEY_ENCRYPTION_SECRET_PREVIOUS (old blobs decryptable during transition).
 * - Public surfaces (getAeoAiConfigAction, settings pages) use sanitizeAeoAiConfigForClient -> booleans only.
 * Direct BYOK per-provider preferred. Never raw keys to client or logs. Production standard.
 */
export const aeoAiConfigs = sqliteTable("aeo_ai_configs", {
  orgId: text()
    .primaryKey()
    .references(() => organization.id, { onDelete: "cascade" }),
  /** JSON array of enabled AEO model identifiers. [] means use CANONICAL_AEO_MODELS defaults. */
  enabledModels: text({ mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
  /** Universal OpenRouter key (useful for many models or when you prefer one key). */
  openrouterKey: text(),
  /** Direct OpenAI key (for gpt-4o and other OpenAI models). */
  openaiKey: text(),
  /** Direct Anthropic key (for Claude models). */
  anthropicKey: text(),
  /** Direct Google Gemini key. */
  geminiKey: text(),
  /** Direct Perplexity key. */
  perplexityKey: text(),
  /** Direct xAI key (for Grok models). */
  xaiKey: text(),
  /**
   * When true (default): OpenRouter acts as the primary router for all models (first-class switch).
   * Direct provider keys are only used as fallbacks or when this is disabled.
   * This gives users explicit control between "one key for everything" vs "custom per-provider".
   * Respected in getAeoLlmResponse / runAllActiveQueries if/else + env/BYOK fallback.
   */
  useOpenRouterAsPrimary: integer({ mode: "boolean" }).notNull().default(true),
  /**
   * Workspace default answer style for checks: "spartan" | "short" | "detailed"
   * | "raw". NULL means "short" (the historical framing). Applies to scheduled
   * runs and seeds the run controls; a manual run can still override per run.
   * Changing it changes what the trend measures — the settings UI says so.
   */
  defaultAnswerStyle: text(),
  updatedAt: integer().notNull().default(sql`(unixepoch())`),
});

/**
 * Competitors tracked per org for AEO visibility / share-of-voice analysis.
 * entityId is the stable key matched against aeoCitations.entityId (for enrichment of name/favicon).
 * isOwned marks the org's own brand entry (for "You" vs rivals).
 * aliases: json string[] used for future fuzzy matching in citations if needed.
 * faviconUrl stored (can be populated via util or manually).
 */
export const aeoCompetitors = sqliteTable(
  "aeo_competitors",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Stable entity key e.g. "acme" or "globex" — unique per org, matches citations.entityId */
    entityId: text().notNull(),
    name: text().notNull(),
    /** Alternative names for matching / display. Stored as JSON string[]. */
    aliases: text({ mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    website: text(),
    faviconUrl: text(),
    isOwned: integer({ mode: "boolean" }).notNull().default(false),
    /**
     * Require an exact-case match for this entity's name and aliases.
     *
     * Detection is a word-boundary substring test, which cannot tell a brand
     * from the common word it borrows: "move the cursor", "a lovable
     * interface", "emergent behaviour" and "chat bubble" all register as
     * mentions. Capitalisation is the one signal that separates the senses, and
     * lowercasing both sides throws it away.
     *
     * Off by default — LLMs sometimes write brand names lowercase, so this
     * must be opted into per entity rather than applied globally.
     */
    matchCaseSensitive: integer({ mode: "boolean" }).notNull().default(false),
    createdAt: integer().notNull().default(sql`(unixepoch())`),
    updatedAt: integer().notNull().default(sql`(unixepoch())`),
  },
  (t) => ({
    orgEntityIdx: uniqueIndex("aeo_comp_org_entity_idx").on(t.orgId, t.entityId),
    orgIdx: index("aeo_comp_org_idx").on(t.orgId),
    entityIdx: index("aeo_comp_entity_idx").on(t.entityId),
  }),
);
