import { NextResponse } from "next/server";
import "server-only";

import { env } from "@/lib/config/env";

/**
 * Simple health/readiness endpoint for Vercel, uptime monitors, and beta ops.
 * - Always returns 200 for liveness (no hard dep on DB at load).
 * - Use ?db=1 for a readiness probe that forces DB init (will fail fast if misconfigured).
 * - Safe to expose publicly; contains no secrets.
 * - Add to your monitoring / pingdom / vercel crons / load balancer checks.
 */
export const maxDuration = 10;

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const wantDb = searchParams.get("db") === "1" || searchParams.get("check") === "db";

  const payload: Record<string, unknown> = {
    status: "ok",
    timestamp: new Date().toISOString(),
    service: "aeo-explorer",
    runtime: process.env.VERCEL ? "vercel" : env.NODE_ENV || "unknown",
  };

  if (wantDb) {
    try {
      // Lazy import + access will trigger ensureDb only on demand.
      const { db } = await import("@/lib/db/client");
      const { sql } = await import("drizzle-orm");
      // Light probe (no schema dep): raw execute via any for libsql/drizzle variant compat.
      // Safe with lazy Proxy. Prefer $client if exposed.
      const d = db as unknown as {
        $client?: { execute?: (q: string) => Promise<unknown> };
        execute?: (q: unknown) => Promise<unknown>;
        run?: (q: unknown) => Promise<unknown>;
        select?: (v: unknown) => { from?: (t: unknown) => Promise<unknown> };
      };
      if (d.$client?.execute) {
        await d.$client.execute("SELECT 1");
      } else if (d.execute) {
        await d.execute(sql`SELECT 1`);
      } else if (d.run) {
        await d.run(sql`SELECT 1`);
      } else {
        // Fallback: a no-op that still exercises the connection path.
        await d.select?.({ v: sql`1` }).from?.(sql.raw("(SELECT 1)"));
      }
      payload.db = "connected";
    } catch (err: unknown) {
      payload.status = "degraded";
      payload.db = "error";
      // SEC-11: never expose raw DB/Turso errors (may contain hosts/DSNs) to unauth callers; only "error" flag.
      console.error("health db probe failed", err);
    }
  }

  // 200 even if degraded (liveness vs readiness convention). Callers inspect body.
  return NextResponse.json(payload, { status: 200 });
}

// Support HEAD for simple ping monitors.
export const HEAD = GET;
