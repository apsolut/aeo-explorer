/**
 * Fixed-window rate limiter with optional durable backend (Phase 10).
 *
 * - Default: bounded in-memory Map (per instance / cold-start reset). Good for
 *   dev and small single-instance deploys. The map is aggressively swept to
 *   bound memory even under key spam.
 * - When UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN are present (and the
 *   packages are installed), switches to @upstash/ratelimit + @upstash/redis for
 *   cross-instance / serverless consistency (recommended for prod on Vercel etc.).
 *
 * The public API is async so both paths can be used uniformly.
 * Returns true when the request is allowed, false when the limit is exceeded (429).
 *
 * Call sites:
 * - /api/orgs/[orgSlug]/chat  (per-member, from defaults.ai.chatPerMemberPerMinute)
 * - /confirm/[token]          (per-IP, hard 10/min to protect the email-token gate)
 *
 */
import "server-only";

import { env } from "@/lib/config/env";

type Window = { count: number; resetAt: number };

const windows = new Map<string, Window>();
const MAX_ENTRIES = 10_000;

// biome-ignore lint/suspicious/noExplicitAny: dynamic import of @upstash/ratelimit (optional dep)
const upstashRatelimitCache: Map<string, any> = new Map(); // key = `${limit}:${windowSec}`
let upstashReady = false;

/** Lazily create (and cache) an Upstash fixed-window limiter for a (limit, window) pair. */
async function getUpstashLimiter(limit: number, windowMs: number) {
  if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
    if (process.env.NODE_ENV === "production") {
      // SEC-05: fail closed in prod on Upstash connection/config (distinct from "not installed") — no per-process memory fallback.
      // Hard-require durable when NODE_ENV=production. Applied to expensive endpoints: aeo runs, chat, presign, invites, confirm, writes etc.
      throw new Error("Rate limiter misconfigured in production (no Upstash)");
    }
    return null;
  }

  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));
  const cacheKey = `${limit}:${windowSec}`;

  if (upstashRatelimitCache.has(cacheKey)) {
    return upstashRatelimitCache.get(cacheKey);
  }

  try {
    const [{ Ratelimit }, { Redis }] = await Promise.all([
      import("@upstash/ratelimit"),
      import("@upstash/redis"),
    ]);

    const redis = Redis.fromEnv(); // reads the standard UPSTASH_REDIS_REST_* vars
    const limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.fixedWindow(limit, `${windowSec} s`),
      analytics: false,
    });

    upstashRatelimitCache.set(cacheKey, limiter);
    if (!upstashReady) {
      upstashReady = true;
      // Only log once in a process
      console.info("[rate-limit] using durable Upstash backend");
    }
    return limiter;
  } catch (err) {
    if (process.env.NODE_ENV === "production") {
      // SEC-05: fail closed on prod (Upstash init error) — no memory fallback (suggested: hard-require in prod).
      throw new Error("Rate limiter misconfigured in production (no Upstash)");
    }
    // Dev: fall back to memory (acceptable).
    console.warn(
      "[rate-limit] Upstash packages unavailable or misconfigured, using in-memory fallback",
      err,
    );
    return null;
  }
}

/**
 * Returns true if the action is allowed under the limit, false if the caller
 * should be throttled (respond 429).
 *
 * The in-memory path is synchronous in effect but we keep the function async
 * for a uniform API with the durable path.
 */
export async function rateLimit(
  key: string,
  opts: {
    limit: number;
    windowMs: number /** Units this call consumes (default 1). */;
    cost?: number;
  },
  now: number = Date.now(),
): Promise<boolean> {
  const cost = Math.max(1, Math.floor(opts.cost ?? 1));
  // Durable path (when configured)
  const upstash = await getUpstashLimiter(opts.limit, opts.windowMs);
  if (upstash) {
    try {
      const { success } = await upstash.limit(
        `apsolut:${key}`,
        cost === 1 ? undefined : { rate: cost },
      );
      return success;
    } catch (err) {
      if (process.env.NODE_ENV === "production") {
        // SEC-05: connection/runtime error to Upstash in prod → fail closed (no silent allow)
        throw new Error("Rate limiter backend unavailable in production");
      }
      // dev: fall through to memory on transient Upstash issue
      console.warn("[rate-limit] Upstash limit() failed, falling back (dev only)", err);
    }
  }

  // In-memory bounded fixed-window (original Phase 1-9 behavior, kept as fallback)
  // Always sweep for leak hygiene at load (beta multi-org rate keys)
  if (windows.size >= MAX_ENTRIES || Math.random() < 0.05) {
    for (const [k, w] of windows) {
      if (now >= w.resetAt) windows.delete(k);
    }
    if (windows.size >= MAX_ENTRIES) windows.clear();
  }
  const window = windows.get(key);
  if (!window || now >= window.resetAt) {
    if (cost > opts.limit) return false;
    windows.set(key, { count: cost, resetAt: now + opts.windowMs });
    return true;
  }
  if (window.count + cost > opts.limit) return false;
  window.count += cost;
  return true;
}
