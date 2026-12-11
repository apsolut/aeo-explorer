import { generateText, type LanguageModel } from "ai";
import { and, eq, gte, sql } from "drizzle-orm";
import { defaults } from "@/lib/config/defaults";
import { isProtectedOrg } from "@/lib/config/protected-orgs";
import { type Db, db as defaultDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { disabledJobTypes } from "@/lib/jobs/runner";
import { activeAiProvider, costCents, effectiveModelId, MODELS, type ModelName } from "./registry";

/** Hard stop when an org's daily token budget is exhausted (register item 3). */
export class BudgetExceededError extends Error {
  constructor(orgId: string, spent: number, budget: number) {
    super(`Org ${orgId} exceeded its daily AI token budget (${spent}/${budget})`);
    this.name = "BudgetExceededError";
  }
}

export class AiKillSwitchError extends Error {
  constructor(kind: string) {
    super(`AI kind "${kind}" is disabled via JOBS_DISABLED`);
    this.name = "AiKillSwitchError";
  }
}

/**
 * Whether an AI kind is killed via JOBS_DISABLED — honors the "*" master switch
 * (the runner does too), so an operator disabling all AI during an incident also
 * stops interactive chat and generateWithUsage, not just background jobs.
 */
export function aiKindDisabled(kind: string): boolean {
  const disabled = disabledJobTypes();
  return disabled.has("*") || disabled.has(kind);
}

function startOfUtcDay(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

export interface BudgetStatus {
  spentTokens: number;
  budgetTokens: number;
  ratio: number;
  alert: boolean;
}

export async function orgBudgetStatus(
  orgId: string,
  database: Db = defaultDb,
  now = new Date(),
): Promise<BudgetStatus> {
  const [row] = await database
    .select({
      tokens: sql<number>`coalesce(sum(${schema.usageEvents.tokensIn} + ${schema.usageEvents.tokensOut}), 0)`,
    })
    .from(schema.usageEvents)
    .where(
      and(
        eq(schema.usageEvents.orgId, orgId),
        gte(schema.usageEvents.createdAt, startOfUtcDay(now)),
      ),
    );
  const spentTokens = row?.tokens ?? 0;
  // The operator's own workspaces run the scheduled checks; a visitor sandbox
  // gets a far smaller allowance.
  const budgetTokens = isProtectedOrg(orgId)
    ? defaults.ai.protectedOrgDailyTokenBudget
    : defaults.ai.perOrgDailyTokenBudget;
  const ratio = budgetTokens <= 0 ? 1 : spentTokens / budgetTokens;
  return { spentTokens, budgetTokens, ratio, alert: ratio >= defaults.ai.budgetAlertRatio };
}

/**
 * Platform-wide spend for the current UTC day, across every org.
 *
 * The per-org cap bounds one account; it does nothing about N accounts. On a
 * public demo with open signup, N is not under our control, so this is the
 * ceiling that actually bounds the bill.
 */
export async function globalBudgetStatus(
  database: Db = defaultDb,
  now = new Date(),
): Promise<BudgetStatus> {
  const [row] = await database
    .select({
      tokens: sql<number>`coalesce(sum(${schema.usageEvents.tokensIn} + ${schema.usageEvents.tokensOut}), 0)`,
    })
    .from(schema.usageEvents)
    .where(gte(schema.usageEvents.createdAt, startOfUtcDay(now)));

  const spentTokens = row?.tokens ?? 0;
  const budgetTokens = defaults.ai.globalDailyTokenBudget;
  const ratio = budgetTokens <= 0 ? 1 : spentTokens / budgetTokens;
  return { spentTokens, budgetTokens, ratio, alert: ratio >= defaults.ai.budgetAlertRatio };
}

/**
 * The single spend gate every run path must pass.
 *
 * Returns a human-readable reason when the run must not proceed, or null when
 * it may. Callers MUST treat a thrown error as "do not run" — the previous
 * shape (a try/catch around the checks) fell through to the paid LLM calls on
 * any DB hiccup, which also defeated the JOBS_DISABLED kill switch at exactly
 * the moment an operator would reach for it.
 */
export async function aeoRunBlockedReason(
  orgId: string,
  database: Db = defaultDb,
): Promise<string | null> {
  if (aiKindDisabled("aeo.visibility")) {
    return "AI visibility runs are temporarily disabled.";
  }
  const [org, global] = await Promise.all([
    orgBudgetStatus(orgId, database),
    globalBudgetStatus(database),
  ]);
  if (org.spentTokens >= org.budgetTokens) {
    return "Daily AI token budget exceeded for this workspace.";
  }
  if (global.spentTokens >= global.budgetTokens) {
    return "The demo's daily AI budget is used up. Try again tomorrow.";
  }
  return null;
}

export interface RecordUsageInput {
  orgId: string;
  provider: string;
  model: string;
  kind: string;
  tokensIn: number;
  tokensOut: number;
  costCents: number;
}

export async function recordUsage(
  input: RecordUsageInput,
  database: Db = defaultDb,
): Promise<void> {
  await database.insert(schema.usageEvents).values(input);
}

export interface GenerateOptions {
  orgId: string;
  kind: string;
  model: ModelName;
  prompt: string;
  system?: string;
  database?: Db;
  /** Test seam: overrides the registry model (e.g. MockLanguageModel). */
  modelOverride?: LanguageModel;
  now?: Date;
}

export interface GenerateOutcome {
  text: string;
  tokensIn: number;
  tokensOut: number;
  costCents: number;
  budget: BudgetStatus;
}

/**
 * The metered path (C§2): every AI call goes through here — kill switch →
 * budget hard-stop → call → usage_events row. The 80% alert currently logs;
 * Phase 10 wires it to Sentry + email.
 */
export async function generateWithUsage(opts: GenerateOptions): Promise<GenerateOutcome> {
  const database = opts.database ?? defaultDb;
  if (aiKindDisabled(opts.kind)) throw new AiKillSwitchError(opts.kind);

  const before = await orgBudgetStatus(opts.orgId, database, opts.now);
  if (before.spentTokens >= before.budgetTokens) {
    throw new BudgetExceededError(opts.orgId, before.spentTokens, before.budgetTokens);
  }

  // Phase 10 owner decision: keep the worst-case pre-flight (documented residual for
  // concurrent N turns) + add this optimistic re-check right before the actual call.
  // This reduces (but does not eliminate) the burst overshoot window.
  const recheck = await orgBudgetStatus(opts.orgId, database, opts.now);
  if (recheck.spentTokens >= recheck.budgetTokens) {
    throw new BudgetExceededError(opts.orgId, recheck.spentTokens, recheck.budgetTokens);
  }

  const entry = MODELS[opts.model];
  const result = await generateText({
    model: opts.modelOverride ?? entry.model(),
    prompt: opts.prompt,
    system: opts.system,
    temperature: entry.defaultParams.temperature,
    maxOutputTokens: entry.defaultParams.maxOutputTokens,
  });

  const tokensIn = result.usage.inputTokens ?? 0;
  const tokensOut = result.usage.outputTokens ?? 0;
  const cost = costCents(opts.model, tokensIn, tokensOut);
  await recordUsage(
    {
      orgId: opts.orgId,
      provider: activeAiProvider() ?? entry.provider,
      model: opts.modelOverride ? entry.modelId : effectiveModelId(opts.model),
      kind: opts.kind,
      tokensIn,
      tokensOut,
      costCents: cost,
    },
    database,
  );

  const after = await orgBudgetStatus(opts.orgId, database, opts.now);
  if (after.alert) {
    console.warn(
      `[ai-budget] org ${opts.orgId} at ${Math.round(after.ratio * 100)}% of daily token budget`,
    );
  }
  return { text: result.text, tokensIn, tokensOut, costCents: cost, budget: after };
}
