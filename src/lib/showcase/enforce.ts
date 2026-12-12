import "server-only";

import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { fairUsageHit } from "./fair-usage-store";
import {
  effectiveMcpIpRpm,
  effectiveMcpRpm,
  formatWindow,
  getMcpFairUsage,
  getShowcaseLimits,
  showcaseMessage,
} from "./limits";

/**
 * Server-side enforcement of the showcase limits, built on the shared
 * fixed-window limiter (Upstash in production, bounded in-memory map in dev
 * when Redis is not configured). Every function returns null when allowed or
 * a friendly message when the caller should be refused.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;

/** MCP: per-user calls per minute (always) and per day (showcase only). */
export async function checkMcpQuota(userId: string): Promise<string | null> {
  const limits = getShowcaseLimits();
  const rpm = effectiveMcpRpm(limits);
  if (!(await rateLimit(`mcp:${userId}`, { limit: rpm, windowMs: MINUTE_MS }))) {
    return limits.enabled
      ? showcaseMessage(
          `Rate limit reached (${rpm} MCP calls per minute). Wait a minute and retry.`,
        )
      : "Rate limit exceeded — wait a minute and retry.";
  }
  if (limits.mcpDailyLimit !== null) {
    const ok = await rateLimit(`mcp:day:${userId}`, {
      limit: limits.mcpDailyLimit,
      windowMs: DAY_MS,
    });
    if (!ok) {
      return showcaseMessage(
        `Daily limit reached (${limits.mcpDailyLimit} MCP calls per day). Try again tomorrow.`,
      );
    }
  }
  return null;
}

/**
 * Daily question checks per workspace (showcase only). `cost` = number of
 * questions the run will check. Protected (operator) orgs are exempt.
 */
export async function checkDailyChecks(
  orgId: string,
  cost: number,
  isProtected = false,
): Promise<string | null> {
  const limits = getShowcaseLimits();
  if (isProtected || limits.dailyChecksLimit === null || cost <= 0) return null;
  const ok = await rateLimit(`showcase:checks:${orgId}`, {
    limit: limits.dailyChecksLimit,
    windowMs: DAY_MS,
    cost,
  });
  if (ok) return null;
  return showcaseMessage(
    cost > 1
      ? `This run would check ${cost} questions, which is more than today's allowance (${limits.dailyChecksLimit} checks per workspace per day). Run single questions or try again tomorrow.`
      : `Today's allowance of ${limits.dailyChecksLimit} checks per workspace is used up. Try again tomorrow.`,
  );
}

const HOUR_MS = 3_600_000;

export type McpIpBurstRefusal = { message: string; retryAfterSec: number };

/**
 * Burst protection for EVERY MCP HTTP request (initialize, tools/list, tool
 * calls, even unauthenticated probes), keyed by the hashed client IP so
 * fresh accounts or tokens cannot dodge it. Returns null when allowed.
 * `ipHash` null (address unknown) skips the check; user-level caps still apply.
 */
export async function checkMcpIpBurst(ipHash: string | null): Promise<McpIpBurstRefusal | null> {
  if (!ipHash) return null;
  const fu = getMcpFairUsage();
  const rpm = effectiveMcpIpRpm(fu);
  if (!(await rateLimit(`mcp:ip:min:${ipHash}`, { limit: rpm, windowMs: MINUTE_MS }))) {
    return {
      message: `Too many MCP requests from your network (limit ${rpm} per minute). Wait a minute and retry.`,
      retryAfterSec: 60,
    };
  }
  if (fu.ipHourly !== null) {
    if (!(await rateLimit(`mcp:ip:hour:${ipHash}`, { limit: fu.ipHourly, windowMs: HOUR_MS }))) {
      return {
        message: showcaseMessage(
          `Too many MCP requests from your network (limit ${fu.ipHourly} per hour). Try again later.`,
        ),
        retryAfterSec: 3600,
      };
    }
  }
  return null;
}

/**
 * Fair-usage cap for MCP "questions" (every tool that reads workspace data).
 * Allows `maxQuestions` per window (default 4 per 7 days on the showcase);
 * the next attempt blocks the caller for a whole window. Counted per user AND
 * per hashed IP together and atomically, so new accounts/tokens from the same
 * IP stay blocked and one account cannot hop IPs. Returns null when allowed
 * or the refusal text for the MCP client. Off for self-hosters by default.
 */
export async function checkMcpFairUsage(
  userId: string,
  ipHash: string | null,
  now: number = Date.now(),
): Promise<string | null> {
  const fu = getMcpFairUsage();
  if (!fu.enabled) return null;
  const subjects = [`user:${userId}`, ...(ipHash ? [`ip:${ipHash}`] : [])];
  const hit = await fairUsageHit(subjects, {
    maxQuestions: fu.maxQuestions,
    windowMs: fu.windowMs,
    now,
  });
  if (!hit.allowed) {
    const days = Math.max(1, Math.ceil((hit.resetAt - now) / 86_400_000));
    return fairUsageMessage(fu.maxQuestions, fu.windowMs, hit.resetAt, days);
  }
  return null;
}

export function fairUsageMessage(
  maxQuestions: number,
  windowMs: number,
  resetAt: number,
  daysLeft: number,
): string {
  return (
    `MCP fair-usage limit reached: the public showcase allows ${maxQuestions} questions per ${formatWindow(windowMs)} ` +
    `per person and network, and this one is used up. Access is blocked until ${new Date(resetAt).toISOString()} ` +
    `(about ${daysLeft} ${daysLeft === 1 ? "day" : "days"}). ` +
    "For unlimited use, self-host AEO Explorer (free, MIT) with your own AI key (BYOK), or see Seenlark Managed at /managed."
  );
}

/**
 * Site-wide daily cap on MCP tool calls across ALL visitors (showcase only).
 * Call it only for calls that already passed the per-user and fair-usage
 * checks, so refused bots do not use up the shared allowance. Returns the
 * refusal text or null.
 */
export async function checkMcpGlobalCalls(): Promise<string | null> {
  const limit = getShowcaseLimits().mcpGlobalDaily;
  if (limit === null) return null;
  if (await rateLimit("mcp:global:calls", { limit, windowMs: DAY_MS })) return null;
  return showcaseMessage(
    `The public demo has reached its total of ${limit} MCP calls for today, across all visitors. Try again tomorrow.`,
  );
}

export type McpConnectKind = "register" | "authorize" | "token";
export type McpConnectRefusal = { message: string; retryAfterSec: number };

/**
 * Connection-flow caps for the MCP OAuth endpoints (showcase only):
 *  - per hashed IP per day (default 3) for each step of the flow
 *    (client registration, authorize, authorization-code exchange), and
 *  - a site-wide daily cap (default 20) on new registrations and on code
 *    exchanges, so a bot swarm cannot open hundreds of connections a day.
 * Returns null when allowed. `ipHash` null skips only the per-IP part.
 */
export async function checkMcpConnectionCap(
  kind: McpConnectKind,
  ipHash: string | null,
): Promise<McpConnectRefusal | null> {
  const limits = getShowcaseLimits();
  const retryAfterSec = 86_400;
  if (limits.mcpConnectIpDaily !== null && ipHash) {
    const ok = await rateLimit(`mcp:connect:${kind}:ip:${ipHash}`, {
      limit: limits.mcpConnectIpDaily,
      windowMs: DAY_MS,
    });
    if (!ok) {
      return {
        message: showcaseMessage(
          `Too many MCP connection attempts from your network today (limit ${limits.mcpConnectIpDaily} per day). Try again tomorrow.`,
        ),
        retryAfterSec,
      };
    }
  }
  // Authorize is an intermediate step; the site-wide cap counts completed
  // connections (registration + code exchange).
  if (limits.mcpConnectGlobalDaily !== null && kind !== "authorize") {
    const ok = await rateLimit(`mcp:connect:${kind}:global`, {
      limit: limits.mcpConnectGlobalDaily,
      windowMs: DAY_MS,
    });
    if (!ok) {
      return {
        message: showcaseMessage(
          `The public demo has reached its limit of ${limits.mcpConnectGlobalDaily} new MCP connections for today, across all visitors. Try again tomorrow.`,
        ),
        retryAfterSec,
      };
    }
  }
  return null;
}
