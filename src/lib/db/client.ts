import "server-only";

import { type Client, createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { env } from "@/lib/config/env";
import * as schema from "./schema";

/**
 * Raw shared Drizzle client — control plane.
 * Golden rule 1: importable ONLY inside src/lib. Features go through their own
 * queries.ts and obtain a database via getOrgDb(ctx) (lib/tenancy, Phase 3).
 * ALL org-scoped feature data (aeo*, chat*, notes*, notifications*) MUST use getOrgDb(ctx) — never direct import db.
 *
 * LAZY INIT (Vercel prep): creation is deferred until first use.
 * - Allows `next build` (and Vercel builds) to succeed even if TURSO_DATABASE_URL
 *   is not present at build time (no local.db file exists on the builder).
 * - Runtime still requires a real DB: **Turso (libsql:// URL + token) REQUIRED for prod (enforced)**.
 * - Dev fallback ONLY: file:./local.db when NODE_ENV !== "production".
 * - **PROD REMOTE ONLY — FRESH ONLINE TURSO**:
 *     TURSO_DATABASE_URL must be `libsql://...` (remote hosted).
 *     NEVER file: or local.db in production.
 *     TURSO_AUTH_TOKEN required for libsql://.
 *     Fresh DB: create at turso.tech → copy libsql:// URL + token → set in Vercel → migrate → deploy.
 *     resolveUrl throws if no TURSO_DATABASE_URL in prod (or local path sneaks in).
 *   (Post security sweep 2026-06-20 + Turso prep: remote-only, fresh Turso DB ready. See .env.example.)
 * - Using Proxy keeps all existing `import { db } from ...; db.select(...)` call sites unchanged.
 */
let _client: Client | null = null;
let _db: ReturnType<typeof createDrizzle> | null = null;

function resolveUrl(): string {
  // PROD: strictly remote libsql:// only. NO local.db / file: EVER for production.
  // Fresh online Turso DB instructions:
  //   1. Provision fresh DB: turso db create ... (or console at turso.tech) → get `libsql://your-db.turso.io`
  //   2. Create token: turso db tokens create ...
  //   3. Set TURSO_DATABASE_URL=libsql://... and TURSO_AUTH_TOKEN=... in Vercel (all envs)
  //   4. Run migrations: pnpm drizzle-kit migrate (with envs)
  //   5. Deploy. Prod will FAIL any attempt at local.db.
  // Dev-only: fallback file:./local.db ONLY if NODE_ENV != production.
  const url = env.TURSO_DATABASE_URL || (env.NODE_ENV !== "production" ? "file:./local.db" : null);
  if (!url) {
    throw new Error(
      "TURSO_DATABASE_URL (must be libsql:// remote) is required in production. Local SQLite (file:./local.db) is dev-only. For fresh online Turso: set libsql:// URL + TURSO_AUTH_TOKEN in Vercel envs. See .env.example.",
    );
  }
  // E2E prod builds (CI + local Playwright) run the production bundle against
  // a throwaway file db BY DESIGN — same detection contract as
  // email/send.ts transportMode. Without this, every DB call in the e2e prod
  // server threw, all auth flows 500'd, and the suite burned its whole CI
  // budget on retries. Real deploys never carry these markers, so the guard
  // stays hard where it matters.
  const isE2ETest =
    (process.env.BETTER_AUTH_SECRET || "").includes("e2e-") ||
    !!process.env.PLAYWRIGHT_TEST ||
    !!process.env.E2E_DEV ||
    !!process.env.E2E_PROD;
  if (env.NODE_ENV === "production" && url.startsWith("file:") && !isE2ETest) {
    throw new Error(
      "Production cannot use file: local.db. Use libsql:// remote Turso URL only. See .env.example.",
    );
  }
  return url;
}

function createDrizzle(client: Client) {
  return drizzle({ client, schema, casing: "snake_case" });
}

function ensureDb() {
  if (!_db) {
    const url = resolveUrl();
    _client = createClient({
      url,
      authToken: env.TURSO_AUTH_TOKEN, // REQUIRED for remote libsql:// Turso DBs. Empty OK only for local file: dev fallback.
    });
    _db = createDrizzle(_client);
  }
  return _db;
}

// Proxy so `db.select`, `db.insert` etc. work exactly as before, but init is lazy.
export const db = new Proxy({} as ReturnType<typeof createDrizzle>, {
  get(_target, prop: string | symbol) {
    const instance = ensureDb();
    // biome-ignore lint/suspicious/noExplicitAny: proxy for lazy db init, dynamic props
    const value = (instance as any)[prop];
    // Bind methods so `db.select(...)` retains correct `this`.
    if (typeof value === "function") {
      return value.bind(instance);
    }
    return value;
  },
}) as ReturnType<typeof createDrizzle>;

export type Db = ReturnType<typeof createDrizzle>;
