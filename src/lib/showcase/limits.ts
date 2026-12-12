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
  mcpDailyLimit: 50,
  /** Site-wide MCP tool calls per day across ALL visitors (demo-abuse backstop). */
  mcpGlobalDaily: 60,
  /** New MCP connections per IP per day (client registration, authorize, code exchange). */
  mcpConnectIpDaily: 3,
  /** New MCP connections site-wide per day (registrations; code exchanges counted separately). */
  mcpConnectGlobalDaily: 20,
  maxAnswersPerResponse: 10,
  maxQuestionsPerOrg: 10,
  dailyChecksLimit: 20,
} as const;

/**
 * MCP fair-usage defaults (live showcase). A visitor may ask a handful of
 * questions through MCP per window; the next attempt blocks them (and their
 * IP) for the whole window. See ./fair-usage.ts and ./enforce.ts.
 */
export const MCP_FAIR_USAGE_DEFAULTS = {
  maxQuestions: 4,
  windowDays: 7,
  /** Showcase only: all MCP HTTP requests per IP per minute / per hour. */
  ipRpm: 30,
  ipHourly: 300,
} as const;

/** Built-in per-IP MCP request cap on every install (all MCP HTTP requests). */
export const BUILT_IN_MCP_IP_RPM = 60;

const DAY_MS = 24 * 60 * 60 * 1000;

export type McpFairUsage = {
  /** false = no fair-usage cap (self-host default). */
  enabled: boolean;
  maxQuestions: number;
  windowMs: number;
  /** null = no cap. */
  ipRpm: number | null;
  ipHourly: number | null;
};

/**
 * MCP fair-usage cap + abuse protection.
 *  - SHOWCASE_LIMITS_ENABLED=true: on by default, 4 questions per 7 days.
 *  - Self-host (flag off): off, unless MCP_FAIR_USAGE_MAX_QUESTIONS is set > 0.
 *  - MCP_FAIR_USAGE_MAX_QUESTIONS=0 switches it off even on the showcase.
 *  - MCP_FAIR_USAGE_WINDOW_DAYS sets the window (and the block length).
 */
export function getMcpFairUsage(source: EnvSource = process.env): McpFairUsage {
  const showcase = envFlag(source.SHOWCASE_LIMITS_ENABLED);
  const rawMax = (source.MCP_FAIR_USAGE_MAX_QUESTIONS ?? "").trim();
  const explicit = rawMax !== "" && Number.isFinite(Number(rawMax)) && Number(rawMax) >= 0;
  const max = explicit
    ? Math.floor(Number(rawMax))
    : showcase
      ? MCP_FAIR_USAGE_DEFAULTS.maxQuestions
      : 0;
  const rawDays = Number((source.MCP_FAIR_USAGE_WINDOW_DAYS ?? "").trim());
  const days =
    Number.isFinite(rawDays) && rawDays > 0 ? rawDays : MCP_FAIR_USAGE_DEFAULTS.windowDays;
  return {
    enabled: max > 0,
    maxQuestions: max > 0 ? max : MCP_FAIR_USAGE_DEFAULTS.maxQuestions,
    windowMs: Math.round(days * DAY_MS),
    ipRpm: showcase ? parseCap(source.SHOWCASE_MCP_IP_RPM, MCP_FAIR_USAGE_DEFAULTS.ipRpm) : null,
    ipHourly: showcase
      ? parseCap(source.SHOWCASE_MCP_IP_HOURLY, MCP_FAIR_USAGE_DEFAULTS.ipHourly)
      : null,
  };
}

/** Effective per-IP MCP requests per minute: the tighter of built-in and showcase caps. */
export function effectiveMcpIpRpm(fu: McpFairUsage): number {
  return fu.ipRpm === null ? BUILT_IN_MCP_IP_RPM : Math.min(BUILT_IN_MCP_IP_RPM, fu.ipRpm);
}

/** "7 days", "1 day", "36 hours" for messages and docs. */
export function formatWindow(windowMs: number): string {
  const days = windowMs / DAY_MS;
  if (Number.isInteger(days)) return days === 1 ? "1 day" : `${days} days`;
  const hours = Math.round(windowMs / 3_600_000);
  return hours === 1 ? "1 hour" : `${hours} hours`;
}

export type ShowcaseLimits = {
  enabled: boolean;
  /** null = no showcase cap (built-in caps still apply). */
  mcpRpm: number | null;
  mcpDailyLimit: number | null;
  mcpGlobalDaily: number | null;
  mcpConnectIpDaily: number | null;
  mcpConnectGlobalDaily: number | null;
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
      mcpGlobalDaily: null,
      mcpConnectIpDaily: null,
      mcpConnectGlobalDaily: null,
      maxAnswersPerResponse: null,
      maxQuestionsPerOrg: null,
      dailyChecksLimit: null,
    };
  }
  return {
    enabled: true,
    mcpRpm: parseCap(source.SHOWCASE_MCP_RPM, SHOWCASE_DEFAULTS.mcpRpm),
    mcpDailyLimit: parseCap(source.SHOWCASE_MCP_DAILY_LIMIT, SHOWCASE_DEFAULTS.mcpDailyLimit),
    mcpGlobalDaily: parseCap(source.SHOWCASE_MCP_GLOBAL_DAILY, SHOWCASE_DEFAULTS.mcpGlobalDaily),
    mcpConnectIpDaily: parseCap(
      source.SHOWCASE_MCP_CONNECT_IP_DAILY,
      SHOWCASE_DEFAULTS.mcpConnectIpDaily,
    ),
    mcpConnectGlobalDaily: parseCap(
      source.SHOWCASE_MCP_CONNECT_GLOBAL_DAILY,
      SHOWCASE_DEFAULTS.mcpConnectGlobalDaily,
    ),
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
