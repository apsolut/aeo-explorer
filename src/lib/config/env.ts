import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

/**
 * The ONLY place process.env is read (golden rule 4).
 * Vars for later phases are optional until their phase lands, then tightened.
 * Fresh Turso prep: libsql:// + token for all prod; see guards + client.ts
 */
export const env = createEnv({
  server: {
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),

    // --- Database (Phase 1) ---
    // No default in zod — we want explicit failure in prod/CI if missing. The "file:./local.db"
    // is a dev-only fallback applied ONLY in db/client when NODE_ENV !== "production".
    // Security sweep 2026-06-20 + fresh Turso prep: **PROD REMOTE ONLY. libsql:// REQUIRED**.
    //   - TURSO_DATABASE_URL MUST start with `libsql://` (e.g. libsql://aeo-xxx.turso.io) for remote hosted Turso.
    //   - NO local.db / file: / sqlite file paths allowed in production. Local is dev-only fallback.
    //   - TURSO_AUTH_TOKEN is REQUIRED for any libsql:// remote (Turso) connection.
    //   - Fresh online Turso DB: 1) create new DB at turso.tech (get libsql:// URL), 2) create token, 3) set BOTH in Vercel envs for Prod/Preview/Dev, 4) pnpm drizzle-kit migrate, 5) deploy. Never use local for prod.
    //   - Prod guards below throw if missing TURSO_DATABASE_URL or (for remote) missing TOKEN.
    // See: src/lib/db/client.ts, .env.example
    TURSO_DATABASE_URL: z.string().optional(),
    TURSO_AUTH_TOKEN: z.string().optional(),

    // --- Auth (Phase 2) ---
    BETTER_AUTH_SECRET: z.string().min(32).optional(),
    BETTER_AUTH_URL: z.url().optional(),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),

    // --- Email (Phase 5) ---
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM: z.string().default("apsolut-starter <onboarding@resend.dev>"),

    // --- Storage: Cloudflare R2 (Phase 6) ---
    R2_ACCOUNT_ID: z.string().optional(),
    R2_ACCESS_KEY_ID: z.string().optional(),
    R2_SECRET_ACCESS_KEY: z.string().optional(),
    R2_BUCKET: z.string().optional(),

    // --- Jobs (Phase 6) ---
    CRON_SECRET: z.string().min(16).optional(), // required in prod via guard below for /api/jobs/worker
    JOBS_DISABLED: z.string().optional(), // comma-separated job types (kill switch), "*" = all
    /** Operator kill switch for MCP tools + /api/auth/oauth2/* (1/true/yes/*). */
    MCP_DISABLED: z.string().optional(),
    // --- Public showcase limits (see src/lib/showcase/limits.ts) ---
    // Unset/false = unlimited (MIT self-host default; built-in safety caps still apply).
    SHOWCASE_LIMITS_ENABLED: z.string().optional(),
    SHOWCASE_MCP_RPM: z.string().optional(),
    SHOWCASE_MCP_DAILY_LIMIT: z.string().optional(),
    SHOWCASE_MAX_ANSWERS_PER_RESPONSE: z.string().optional(),
    SHOWCASE_MAX_QUESTIONS_PER_ORG: z.string().optional(),
    SHOWCASE_DAILY_CHECKS_LIMIT: z.string().optional(),
    // MCP fair usage (see getMcpFairUsage in src/lib/showcase/limits.ts): N questions per
    // window, then a block for the whole window. On by default with SHOWCASE_LIMITS_ENABLED
    // (4 per 7 days); 0 = off. Per-IP burst caps, site-wide daily call/connection caps are showcase-only.
    MCP_FAIR_USAGE_MAX_QUESTIONS: z.string().optional(),
    MCP_FAIR_USAGE_WINDOW_DAYS: z.string().optional(),
    /** Secret for hashing client IPs (falls back to BETTER_AUTH_SECRET). */
    MCP_FAIR_USAGE_SALT: z.string().optional(),
    SHOWCASE_MCP_IP_RPM: z.string().optional(),
    SHOWCASE_MCP_IP_HOURLY: z.string().optional(),
    SHOWCASE_MCP_GLOBAL_DAILY: z.string().optional(),
    SHOWCASE_MCP_CONNECT_IP_DAILY: z.string().optional(),
    SHOWCASE_MCP_CONNECT_GLOBAL_DAILY: z.string().optional(),
    ADMIN_EMAILS: z.string().optional(), // comma-separated allowlist for /admin (register 6)
    /**
     * Comma-separated org IDs that may spend the platform's own provider keys,
     * and that the nightly demo reset must never touch. Everything else is a
     * demo sandbox: BYOK-only, wiped daily.
     *
     * Unset means "no org is privileged" — every workspace must bring its own
     * key. That is the safe default for a public deployment: forgetting to set
     * this cannot cause spending, only refusals.
     */
    DEMO_PROTECTED_ORG_IDS: z.string().optional(),
    /**
     * Org ID every new sign-up is added to as a `member`: the read-only
     * showcase holding the real premium data. Unset means new users get only
     * their own sandbox, which is the safe default — a wrong ID here would
     * hand strangers membership of the wrong workspace.
     */
    DEMO_SHOWCASE_ORG_ID: z.string().optional(),

    // --- Rate limiting (Phase 10 hardening) ---
    UPSTASH_REDIS_REST_URL: z.string().optional(),
    UPSTASH_REDIS_REST_TOKEN: z.string().optional(),

    // --- AI (Phases 7, 8, 8b) ---
    DEEPGRAM_API_KEY: z.string().optional(),
    ANTHROPIC_API_KEY: z.string().optional(),
    OPENROUTER_API_KEY: z.string().optional(), // one key, many models — auto-fallback when no direct key
    VOYAGE_API_KEY: z.string().optional(),
    OPENAI_API_KEY: z.string().optional(),
    PERPLEXITY_API_KEY: z.string().optional(),
    GEMINI_API_KEY: z.string().optional(),
    XAI_API_KEY: z.string().optional(),

    // Encryption key for storing provider API keys at rest (exactly 32 bytes when base64-decoded).
    // min(43) allows for standard 32-byte base64 (~44 chars incl padding) with margin.
    AI_KEY_ENCRYPTION_SECRET: z
      .string()
      .min(43)
      .refine((s) => {
        try {
          return Buffer.from(s, "base64").length === 32;
        } catch {
          return false;
        }
      }, "AI_KEY_ENCRYPTION_SECRET must be base64 encoding of exactly 32 bytes")
      .optional(),

    // Optional previous key (same format) to allow graceful rotation of AI_KEY_ENCRYPTION_SECRET.
    // When rotating: set the OLD value here temporarily; new blobs use current, old ones decrypt via previous.
    // After all keys re-saved (or one-time script), can drop. Single-key fallback if absent.
    AI_KEY_ENCRYPTION_SECRET_PREVIOUS: z
      .string()
      .min(43)
      .refine((s) => {
        try {
          return Buffer.from(s, "base64").length === 32;
        } catch {
          return false;
        }
      }, "AI_KEY_ENCRYPTION_SECRET_PREVIOUS must be base64 encoding of exactly 32 bytes")
      .optional(),
  },
  client: {
    NEXT_PUBLIC_APP_URL: z.url().default("http://localhost:5173"),
    // --- Legal pages operator details (all optional; neutral placeholders when unset) ---
    NEXT_PUBLIC_LEGAL_OPERATOR_NAME: z.string().optional(),
    NEXT_PUBLIC_LEGAL_STREET: z.string().optional(),
    NEXT_PUBLIC_LEGAL_CITY_POSTAL_CODE: z.string().optional(),
    NEXT_PUBLIC_LEGAL_COUNTRY: z.string().optional(),
    NEXT_PUBLIC_LEGAL_EMAIL: z.string().optional(),
    NEXT_PUBLIC_LEGAL_PHONE: z.string().optional(),
    NEXT_PUBLIC_LEGAL_WEBSITE: z.string().optional(),
    /** Built-in "Ask AI" chat. Off unless "true"/"1" (bring your own AI via MCP instead). */
    NEXT_PUBLIC_ENABLE_ASK_AI: z.string().optional(),
  },
  experimental__runtimeEnv: {
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    NEXT_PUBLIC_LEGAL_OPERATOR_NAME: process.env.NEXT_PUBLIC_LEGAL_OPERATOR_NAME,
    NEXT_PUBLIC_LEGAL_STREET: process.env.NEXT_PUBLIC_LEGAL_STREET,
    NEXT_PUBLIC_LEGAL_CITY_POSTAL_CODE: process.env.NEXT_PUBLIC_LEGAL_CITY_POSTAL_CODE,
    NEXT_PUBLIC_LEGAL_COUNTRY: process.env.NEXT_PUBLIC_LEGAL_COUNTRY,
    NEXT_PUBLIC_LEGAL_EMAIL: process.env.NEXT_PUBLIC_LEGAL_EMAIL,
    NEXT_PUBLIC_LEGAL_PHONE: process.env.NEXT_PUBLIC_LEGAL_PHONE,
    NEXT_PUBLIC_LEGAL_WEBSITE: process.env.NEXT_PUBLIC_LEGAL_WEBSITE,
    NEXT_PUBLIC_ENABLE_ASK_AI: process.env.NEXT_PUBLIC_ENABLE_ASK_AI,
  },
  skipValidation: !!process.env.SKIP_ENV_VALIDATION,
  emptyStringAsUndefined: true,
});

// Sanitize in case .env got mangled with quotes/backslashes during edits
const rawAppUrl = env.NEXT_PUBLIC_APP_URL || "http://localhost:5173";
export const APP_URL = rawAppUrl.trim().replace(/^["\\]+|["\\]+$/g, "");

/**
 * Production readiness: critical secrets must be present in prod.
 * Per SEC-04 (build/runtime scoping): SKIP_ENV_VALIDATION=1 is respected here ONLY as build-time signal
 * (set by build-prod.js / Vercel / CI). If SKIP set at *runtime* in prod it would weaken (risk), but
 * real deploys never set SKIP at runtime. Guards enforce for safety when not in build.
 * Turso note: TURSO_* (libsql:// URL + token) required for remote fresh DBs. Remote-only for prod (no local.db).
 */
const isBuildSkip = !!process.env.SKIP_ENV_VALIDATION;
if (env.NODE_ENV === "production" && !isBuildSkip && !env.BETTER_AUTH_SECRET) {
  // Enforced unless build-skip. (SEC-04)
  throw new Error("BETTER_AUTH_SECRET is required in production (32+ chars). Set it in env.");
}
if (env.NODE_ENV === "production" && !isBuildSkip && !env.AI_KEY_ENCRYPTION_SECRET) {
  throw new Error(
    "AI_KEY_ENCRYPTION_SECRET is required in production (32-byte base64 encoded). Set it to enable secure storage of provider API keys.",
  );
}
// Note: AI_KEY_ENCRYPTION_SECRET_PREVIOUS is optional (only during rotation windows).
if (env.NODE_ENV === "production" && !isBuildSkip && !env.CRON_SECRET) {
  throw new Error(
    "CRON_SECRET is required in production (min 16 chars). Set it to protect /api/jobs/worker.",
  );
}
// SEC-04 + remote Turso compat (no local-only): URL required for prod remote DB (Turso).
// Fresh online Turso DB: MUST use libsql:// remote. No local.db/file: in prod (enforced here + client).
//
// Both guards below take `!isBuildSkip`, like their three siblings above. They
// did not, and that asymmetry broke every production build: `next build`
// collects page data for /_not-found, which reaches the db client, which loads
// this module — so the throw fired during the build even though
// SKIP_ENV_VALIDATION=1 was set, and the build died with the genuinely
// confusing "Failed to collect page data for /_not-found". Runtime safety is
// unchanged: nothing sets SKIP_ENV_VALIDATION at runtime, so a real deploy
// missing these still refuses to serve.
if (env.NODE_ENV === "production" && !isBuildSkip && !env.TURSO_DATABASE_URL) {
  throw new Error(
    "TURSO_DATABASE_URL is required in production (remote Turso/LibSQL with libsql:// URL). NO local.db / file: for prod. Provision fresh hosted DB at turso.tech, set libsql:// + token in Vercel.",
  );
}
// Only a REMOTE database needs a token. The previous condition fired on any
// non-empty URL, including `file:./local.db`, while its own message spoke of
// libsql:// — so CI's e2e job, which deliberately uses a local file and needs
// no token, was rejected for missing one.
const isRemoteDb = /^(libsql|wss?|https?):\/\//.test(env.TURSO_DATABASE_URL ?? "");
if (env.NODE_ENV === "production" && !isBuildSkip && isRemoteDb && !env.TURSO_AUTH_TOKEN) {
  // For remote Turso (libsql://), token is required. (Local file: dev only, no token needed.)
  throw new Error(
    "TURSO_AUTH_TOKEN is required in production for remote Turso/LibSQL (libsql://).",
  );
}
