import "server-only";

import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { effectiveMcpRpm, getShowcaseLimits, showcaseMessage } from "./limits";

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
