/**
 * Public showcase limits (pure config + helpers, safe to import anywhere).
 *
 * AEO Explorer is MIT and unlimited by default: with SHOWCASE_LIMITS_ENABLED
 * unset or false, nothing here tightens anything and only the app's built-in
 * safety caps apply. On a public live showcase, SHOWCASE_LIMITS_ENABLED=true
 * turns on the caps below; each number can be overridden by its own env var
 * (0 = that cap off). Values are read at call time so tests and runtime agree.
 *
 * Enforcement lives in ./enforce.ts (server-only, uses the shared limiter).
 */
import { envFlag } from "@/lib/config/features";

/** Built-in caps that apply to every install, showcase or not. */
export const BUILT_IN_LIMITS = {
  mcpCallsPerMinute: 20,
  questionsPerOrg: 25,
} as const;

/** Defaults used when SHOWCASE_LIMITS_ENABLED=true and a number is unset. */
export const SHOWCASE_DEFAULTS = {
  mcpRpm: 10,
  mcpDailyLimit: 200,
  maxAnswersPerResponse: 10,
  maxQuestionsPerOrg: 10,
  dailyChecksLimit: 20,
} as const;

export type ShowcaseLimits = {
  enabled: boolean;
  /** null = no showcase cap (built-in caps still apply). */
  mcpRpm: number | null;
  mcpDailyLimit: number | null;
  maxAnswersPerResponse: number | null;
  maxQuestionsPerOrg: number | null;
  dailyChecksLimit: number | null;
};

type EnvSource = Record<string, string | undefined>;

function parseCap(raw: string | undefined, fallback: number): number | null {
  const trimmed = (raw ?? "").trim();
  if (trimmed === "") return fallback;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return fallback;
  if (n === 0) return null; // explicit "this cap off"
  return Math.floor(n);
}

export function getShowcaseLimits(source: EnvSource = process.env): ShowcaseLimits {
  if (!envFlag(source.SHOWCASE_LIMITS_ENABLED)) {
    return {
      enabled: false,
      mcpRpm: null,
      mcpDailyLimit: null,
      maxAnswersPerResponse: null,
      maxQuestionsPerOrg: null,
      dailyChecksLimit: null,
    };
  }
  return {
    enabled: true,
    mcpRpm: parseCap(source.SHOWCASE_MCP_RPM, SHOWCASE_DEFAULTS.mcpRpm),
    mcpDailyLimit: parseCap(source.SHOWCASE_MCP_DAILY_LIMIT, SHOWCASE_DEFAULTS.mcpDailyLimit),
    maxAnswersPerResponse: parseCap(
      source.SHOWCASE_MAX_ANSWERS_PER_RESPONSE,
      SHOWCASE_DEFAULTS.maxAnswersPerResponse,
    ),
    maxQuestionsPerOrg: parseCap(
      source.SHOWCASE_MAX_QUESTIONS_PER_ORG,
      SHOWCASE_DEFAULTS.maxQuestionsPerOrg,
    ),
    dailyChecksLimit: parseCap(
      source.SHOWCASE_DAILY_CHECKS_LIMIT,
      SHOWCASE_DEFAULTS.dailyChecksLimit,
    ),
  };
}

/** Effective MCP calls per minute: the tighter of built-in and showcase caps. */
export function effectiveMcpRpm(limits: ShowcaseLimits): number {
  return limits.mcpRpm === null
    ? BUILT_IN_LIMITS.mcpCallsPerMinute
    : Math.min(BUILT_IN_LIMITS.mcpCallsPerMinute, limits.mcpRpm);
}

/** Effective question cap per workspace. Protected (operator) orgs keep the built-in cap. */
export function effectiveQuestionCap(limits: ShowcaseLimits, isProtected = false): number {
  if (isProtected || limits.maxQuestionsPerOrg === null) return BUILT_IN_LIMITS.questionsPerOrg;
  return Math.min(BUILT_IN_LIMITS.questionsPerOrg, limits.maxQuestionsPerOrg);
}

export const SELF_HOST_HINT =
  "Self-host AEO Explorer (free, MIT) for unlimited use, or see Seenlark Managed at /managed.";

export function showcaseMessage(what: string): string {
  return `${what} This is a limit of the public live showcase. ${SELF_HOST_HINT}`;
}

export type RowCapNote = {
  truncated: true;
  limit: number;
  total: number;
  note: string;
};

/**
 * Cap a list to `max` rows. Returns the rows plus a `limit` note when rows
 * were dropped, so MCP clients can tell the answer is partial.
 */
export function capRows<T>(
  rows: readonly T[],
  max: number | null,
): { rows: T[]; limit?: RowCapNote } {
  if (max === null || rows.length <= max) return { rows: [...rows] };
  return {
    rows: rows.slice(0, max),
    limit: {
      truncated: true,
      limit: max,
      total: rows.length,
      note: showcaseMessage(`Showing the first ${max} of ${rows.length} rows.`),
    },
  };
}
