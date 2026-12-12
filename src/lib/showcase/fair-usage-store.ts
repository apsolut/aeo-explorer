import "server-only";

import { env } from "@/lib/config/env";

/**
 * Durable counter + block store for the MCP fair-usage cap.
 *
 * Semantics (identical in both backends):
 *  - A "hit" is one question. Each subject (user id, hashed IP) has a counter
 *    that starts at its first question and expires `windowMs` later.
 *  - Questions 1..max are allowed. The (max+1)th attempt is REFUSED and puts a
 *    block on every subject of that request for `windowMs` (the attempt is
 *    not consumed; the counters are dropped, the block is what remains).
 *  - While any subject is blocked, every attempt is refused with the latest
 *    reset time. All subjects of one request are checked and updated
 *    atomically, so concurrent calls cannot slip past the cap.
 *
 * Backends:
 *  - Upstash Redis (production; one Lua script = one atomic round trip). It is
 *    already REQUIRED in production by the shared rate limiter, so this needs
 *    no database migration and survives serverless cold starts.
 *  - Bounded in-memory Map for dev/tests when Upstash is not configured.
 *    In production without Upstash this throws (fail closed), like rateLimit.
 */

export type FairUsageHit = { allowed: true; used: number } | { allowed: false; resetAt: number };

export type FairUsageParams = {
  maxQuestions: number;
  windowMs: number;
  now?: number;
};

const PREFIX = "apsolut:mcpfu";

/** KEYS = [block1, count1, block2, count2, ...]; ARGV = max, windowMs, now. Returns {allowed, resetAtOrUsed}. */
export const FAIR_USAGE_LUA = `
local max = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local now = tonumber(ARGV[3])
local n = #KEYS / 2
local latest = 0
for i = 1, n do
  local b = redis.call('GET', KEYS[2 * i - 1])
  if b then
    local t = tonumber(b)
    if t and t > latest then latest = t end
  end
end
if latest > 0 then return {0, latest} end
local used = 0
local over = false
for i = 1, n do
  local c = redis.call('INCR', KEYS[2 * i])
  if c == 1 then redis.call('PEXPIRE', KEYS[2 * i], windowMs) end
  if c > used then used = c end
  if c > max then over = true end
end
if over then
  local resetAt = now + windowMs
  for i = 1, n do
    redis.call('SET', KEYS[2 * i - 1], tostring(resetAt), 'PX', windowMs)
    redis.call('DEL', KEYS[2 * i])
  end
  return {0, resetAt}
end
return {1, used}
`;

type Counter = { count: number; expiresAt: number };
const counters = new Map<string, Counter>();
const blocks = new Map<string, number>(); // key -> resetAt (ms)
const MAX_ENTRIES = 10_000;

function sweep(now: number) {
  if (counters.size + blocks.size < MAX_ENTRIES) return;
  for (const [k, c] of counters) if (now >= c.expiresAt) counters.delete(k);
  for (const [k, t] of blocks) if (now >= t) blocks.delete(k);
  if (counters.size + blocks.size >= MAX_ENTRIES) {
    // Never drop live blocks silently under key spam: shed counters first.
    counters.clear();
  }
}

/** Same algorithm as FAIR_USAGE_LUA, in process memory (dev/tests only). */
export function memoryFairUsageHit(subjects: string[], p: Required<FairUsageParams>): FairUsageHit {
  const { maxQuestions, windowMs, now } = p;
  sweep(now);
  let latest = 0;
  for (const s of subjects) {
    const t = blocks.get(s);
    if (t !== undefined && now < t && t > latest) latest = t;
    if (t !== undefined && now >= t) blocks.delete(s);
  }
  if (latest > 0) return { allowed: false, resetAt: latest };
  let used = 0;
  let over = false;
  for (const s of subjects) {
    let c = counters.get(s);
    if (!c || now >= c.expiresAt) c = { count: 0, expiresAt: now + windowMs };
    c.count += 1;
    counters.set(s, c);
    used = Math.max(used, c.count);
    if (c.count > maxQuestions) over = true;
  }
  if (over) {
    const resetAt = now + windowMs;
    for (const s of subjects) {
      blocks.set(s, resetAt);
      counters.delete(s);
    }
    return { allowed: false, resetAt };
  }
  return { allowed: true, used };
}

/** Test helper: forget all in-memory state. */
export function resetMemoryFairUsage() {
  counters.clear();
  blocks.clear();
}

/**
 * Record one question for all `subjects` (e.g. `user:<id>`, `ip:<hash>`) and
 * decide. Throws in production when the durable backend is missing or down.
 */
export async function fairUsageHit(
  subjects: string[],
  params: FairUsageParams,
): Promise<FairUsageHit> {
  const p = { ...params, now: params.now ?? Date.now() };
  const keys = [...new Set(subjects)];
  if (keys.length === 0) throw new Error("fairUsageHit needs at least one subject");

  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    try {
      const { Redis } = await import("@upstash/redis");
      const redis = Redis.fromEnv();
      const redisKeys = keys.flatMap((k) => [`${PREFIX}:block:${k}`, `${PREFIX}:count:${k}`]);
      const res = (await redis.eval(FAIR_USAGE_LUA, redisKeys, [
        String(p.maxQuestions),
        String(p.windowMs),
        String(p.now),
      ])) as [number, number];
      const [flag, value] = res;
      return Number(flag) === 1
        ? { allowed: true, used: Number(value) }
        : { allowed: false, resetAt: Number(value) };
    } catch (err) {
      if (process.env.NODE_ENV === "production") {
        throw new Error("MCP fair-usage store unavailable in production");
      }
      console.warn("[mcp-fair-usage] Upstash failed, using memory (dev only)", err);
    }
  } else if (process.env.NODE_ENV === "production") {
    throw new Error("MCP fair-usage store misconfigured in production (no Upstash)");
  }
  return memoryFairUsageHit(keys, p);
}
