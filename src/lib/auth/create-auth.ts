import { createId } from "@paralleldrive/cuid2";
import { mcp } from "@better-auth/mcp";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { jwt, magicLink, organization } from "better-auth/plugins";
import { and, desc, eq, ne } from "drizzle-orm";
import "server-only";

import { env } from "@/lib/config/env";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { sendEmail, sendTemplateEmail } from "@/lib/email/send";
import { personalOrgName, uniqueSlug } from "./slugs";

/**
 * Most recently joined org for a user — personal org right after sign-up.
 *
 * The shared showcase membership is EXCLUDED. It is granted to everyone at
 * sign-up, so counting it here broke both callers: the sign-in fallback
 * landed returning users in the demo instead of their own workspace, and —
 * worse — after the nightly sandbox wipe deleted a user's personal org, the
 * surviving showcase membership made ensurePersonalOrg believe a workspace
 * still existed, so the "every user has a personal workspace" guarantee
 * never healed and the account became permanently read-only.
 */
async function latestOrgIdFor(db: Db, userId: string): Promise<string | null> {
  const showcaseId = env.DEMO_SHOWCASE_ORG_ID;
  const rows = await db
    .select({ organizationId: schema.member.organizationId })
    .from(schema.member)
    .where(
      showcaseId
        ? and(eq(schema.member.userId, userId), ne(schema.member.organizationId, showcaseId))
        : eq(schema.member.userId, userId),
    )
    .orderBy(desc(schema.member.createdAt))
    .limit(1);
  return rows[0]?.organizationId ?? null;
}

/**
 * Last org the user actively used, if they still belong to it (supastarter
 * adoption): preferred over latest-joined so an org switch survives sign-out.
 */
async function lastActiveOrgIdFor(db: Db, userId: string): Promise<string | null> {
  const rows = await db
    .select({ lastActive: schema.user.lastActiveOrganizationId })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  const lastActive = rows[0]?.lastActive;
  if (!lastActive) return null;
  const membership = await db
    .select({ id: schema.member.id })
    .from(schema.member)
    .where(and(eq(schema.member.userId, userId), eq(schema.member.organizationId, lastActive)))
    .limit(1);
  return membership.length > 0 ? lastActive : null;
}

function isUniqueViolation(err: unknown): boolean {
  return /UNIQUE|SQLITE_CONSTRAINT/i.test(`${String(err)} ${String((err as Error)?.cause ?? "")}`);
}

/**
 * Sign-up guarantee (blueprint Phase 2): every user has a personal workspace
 * (mode 'personal', unique slug) with an owner membership. Called from BOTH
 * database hooks because better-auth 1.6.x runs session.create.before BEFORE
 * user.create.after — and on a remote DB (Turso latency) the two hook bodies
 * can OVERLAP. Two defenses, per golden rule 10 (never check-then-insert):
 *  - same-process: an in-flight promise per user dedupes concurrent calls
 *  - cross-process: the slug INSERT is the arbiter — on UNIQUE violation we
 *    retry with the next suffix; after winning, a membership re-check catches
 *    the case where the other racer already finished a different org.
 */
const inflightPersonalOrg = new Map<string, Promise<string | null>>();

export async function ensurePersonalOrg(db: Db, userId: string): Promise<string | null> {
  const existing = await latestOrgIdFor(db, userId);
  if (existing) return existing;

  const pending = inflightPersonalOrg.get(userId);
  if (pending) return pending;
  const created = createPersonalOrg(db, userId).finally(() => {
    inflightPersonalOrg.delete(userId);
  });
  inflightPersonalOrg.set(userId, created);
  return created;
}

async function createPersonalOrg(db: Db, userId: string): Promise<string | null> {
  const userRow = await db
    .select({ name: schema.user.name })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  if (userRow.length === 0) return null; // user row not committed yet

  const name = personalOrgName(userRow[0]?.name);
  const base = await uniqueSlug(name, async (candidate) => {
    const taken = await db
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(eq(schema.organization.slug, candidate))
      .limit(1);
    return taken.length > 0;
  });

  // Constraint-driven create: the unique index decides, we just retry suffixes.
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${createId().slice(0, 6)}`;
    const orgId = createId();
    try {
      await db.insert(schema.organization).values({
        id: orgId,
        name,
        slug,
        mode: "personal",
        createdAt: new Date(),
      });
    } catch (err) {
      if (isUniqueViolation(err)) continue; // slug raced away — next suffix
      throw err;
    }
    // Won the slug. If a cross-process racer finished a different org for this
    // user meanwhile, prefer theirs and drop our memberless shell.
    const raced = await latestOrgIdFor(db, userId);
    if (raced) {
      await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
      return raced;
    }
    await db.insert(schema.member).values({
      id: createId(),
      organizationId: orgId,
      userId,
      role: "owner",
      createdAt: new Date(),
    });
    return orgId;
  }
  return null;
}

/**
 * Add a new user to the read-only showcase workspace as a `member`.
 *
 * This is what makes a public demo worth visiting: the visitor lands with real
 * premium data to explore, alongside their own sandbox where they can actually
 * run checks. `member` is the whole trust boundary — no runs, no provider keys,
 * no other members' emails (see lib/tenancy/permissions).
 *
 * Best-effort and idempotent: sign-up must never fail because the showcase is
 * misconfigured, and a re-run must not create a second membership row.
 */
async function joinShowcaseOrg(db: Db, userId: string): Promise<void> {
  const showcaseId = env.DEMO_SHOWCASE_ORG_ID?.trim();
  if (!showcaseId) return;

  try {
    const [org] = await db
      .select({ id: schema.organization.id })
      .from(schema.organization)
      .where(eq(schema.organization.id, showcaseId))
      .limit(1);
    // A wrong ID must not silently do nothing forever — say so once, loudly.
    if (!org) {
      console.error(`[auth] DEMO_SHOWCASE_ORG_ID=${showcaseId} does not exist — skipping join`);
      return;
    }

    const existing = await db
      .select({ id: schema.member.id })
      .from(schema.member)
      .where(and(eq(schema.member.userId, userId), eq(schema.member.organizationId, showcaseId)))
      .limit(1);
    if (existing.length > 0) return;

    await db.insert(schema.member).values({
      id: createId(),
      organizationId: showcaseId,
      userId,
      role: "member",
      createdAt: new Date(),
    });
  } catch (err) {
    // Never block sign-up: the personal sandbox already exists at this point.
    console.error("[auth] showcase join failed", err);
  }
}

/**
 * Canonical MCP protected-resource identifier (RFC 8707/9728): the public
 * /api/mcp endpoint. Tokens are audience-bound to it. Must match the value
 * passed to requireMcpAuth in src/app/api/[transport]/route.ts.
 */
export function mcpResourceUrl(): string {
  const base = env.BETTER_AUTH_URL ?? env.NEXT_PUBLIC_APP_URL ?? "http://localhost:5173";
  return `${base.replace(/\/+$/, "")}/api/mcp`;
}

/**
 * Better Auth factory (Phase 2). The app singleton lives in lib/auth/auth.ts;
 * tests construct isolated instances against temp databases.
 */
function isAutomatedTestRuntime(): boolean {
  return (
    env.NODE_ENV === "test" ||
    (process.env.BETTER_AUTH_SECRET || "").includes("e2e-") ||
    !!process.env.PLAYWRIGHT_TEST ||
    !!process.env.E2E_DEV ||
    !!process.env.E2E_PROD
  );
}

export function createAuth(db: Db) {
  // SEC-04: enforce BETTER_AUTH_SECRET truthiness inside createAuth() regardless of env/SKIP (as suggested).
  // Prod always throws via env.ts too; dev allows for DX only.
  if (!env.BETTER_AUTH_SECRET) {
    if (env.NODE_ENV === "production") {
      throw new Error("BETTER_AUTH_SECRET missing — sessions would be insecure.");
    }
  }
  const requireVerifiedEmail = env.NODE_ENV === "production" && !isAutomatedTestRuntime();
  return betterAuth({
    baseURL: env.BETTER_AUTH_URL ?? env.NEXT_PUBLIC_APP_URL ?? "http://localhost:5173",
    disabledPaths: ["/token"],
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, { provider: "sqlite", schema }),
    user: {
      additionalFields: {
        lastActiveOrganizationId: { type: "string", required: false, input: false },
        onboardingComplete: { type: "boolean", required: false, defaultValue: false, input: false },
        locale: { type: "string", required: false, input: false },
      },
    },
    emailAndPassword: {
      enabled: true,
      revokeSessionsOnPasswordReset: true, // register item 10
      // Production (non-e2e): no session until the address is proven. Closes
      // ADMIN_EMAILS takeover via unverified signup and Better Auth's
      // USER_ALREADY_EXISTS enumeration. Dev/test/e2e keep auto-sign-in.
      requireEmailVerification: requireVerifiedEmail,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail(
          {
            to: user.email,
            subject: "Reset your password",
            text: `Reset your password: ${url}`,
          },
          true,
        );
      },
      onPasswordReset: async ({ user }) => {
        const { revokeUserOauthGrants } = await import("./oauth-grants");
        await revokeUserOauthGrants(user.id, db);
      },
    },
    emailVerification: {
      sendOnSignUp: true, // Owner decision (Phase 10): verification email is sent (best-effort).
      // No hard enforcement in runner/enqueue for the general kit (buyers may want unverified free-tier signups).
      // If stricter is wanted, gate in job runner or before enqueue using user.emailVerified.
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail({
          to: user.email,
          subject: "Verify your email",
          text: `Verify your email: ${url}`,
        });
      },
    },
    account: {
      // Security (GHSA-965c-763c-88jm): with magic link + Google sign-in, DB-stored
      // OAuth state could be replayed as a magic-link token on better-auth < 1.7.7.
      // Fixed upstream in 1.7.7 (now on 1.7.30); cookie-backed state is kept as
      // defense in depth.
      storeStateStrategy: "cookie",
    },
    socialProviders: {
      ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,
              clientSecret: env.GOOGLE_CLIENT_SECRET,
            },
          }
        : {}),
    },
    rateLimit: {
      // Register item 10: production defense. Dev/test stay unthrottled —
      // Better Auth's strict per-endpoint limits (e.g. sign-up) otherwise
      // 429 legitimate e2e automation.
      enabled: env.NODE_ENV === "production",
      window: 60,
      max: 30,
    },
    databaseHooks: {
      user: {
        create: {
          after: async (newUser) => {
            await ensurePersonalOrg(db, newUser.id);
            await joinShowcaseOrg(db, newUser.id);
            // Welcome email is best-effort; never block sign-up on transport.
            try {
              await sendTemplateEmail(newUser.email, "welcome", {
                name: newUser.name,
                workspaceName: personalOrgName(newUser.name),
                appUrl: env.BETTER_AUTH_URL ?? env.NEXT_PUBLIC_APP_URL ?? "http://localhost:5173",
              });
            } catch (err) {
              console.error("welcome email failed", err);
            }
          },
        },
      },
      session: {
        create: {
          before: async (newSession) => ({
            data: {
              ...newSession,
              activeOrganizationId:
                (await lastActiveOrgIdFor(db, newSession.userId)) ??
                (await ensurePersonalOrg(db, newSession.userId)),
            },
          }),
        },
        update: {
          // setActive() updates the session row — persist the choice on the
          // user so the next sign-in restores it (supastarter adoption).
          after: async (updatedSession) => {
            const activeOrgId = (updatedSession as { activeOrganizationId?: string | null })
              .activeOrganizationId;
            if (activeOrgId) {
              await db
                .update(schema.user)
                .set({ lastActiveOrganizationId: activeOrgId })
                .where(eq(schema.user.id, updatedSession.userId));
            }
          },
        },
      },
    },
    plugins: [
      // Passwordless sign-in. In dev (no RESEND_API_KEY) the link prints to
      // the terminal — Supabase-local-style DX, zero email setup. New emails
      // sign UP via the link too; the personal-org hook runs as usual.
      magicLink({
        sendMagicLink: async ({ email, url }) => {
          await sendEmail(
            {
              to: email,
              subject: "Your sign-in link",
              text: `Sign in with this link (valid briefly):\n${url}`,
            },
            true,
          );
        },
      }),
      // Signs the OAuth provider's ID/access tokens (JWT access tokens are
      // verified by /api/mcp against this key set). /token and the session
      // JWT header stay off so a session JWT can't be mistaken for an access token.
      jwt({ disableSettingJwtHeader: true }),
      // The app as an OAuth 2.1 provider for MCP clients (AI agents): agents get
      // bounced through the normal sign-in page and consent screen and come back
      // with a resource-bound access token tied to a real user. Consumed by
      // /api/[transport] via requireMcpAuth — that route exposes READ-ONLY
      // tools; tenancy still resolves per-user, so an agent sees exactly what
      // its human could. better-auth 1.7 moved this plugin out of core into
      // @better-auth/mcp; endpoints are /api/auth/oauth2/* (were /api/auth/mcp/*).
      // Dynamic client registration stays enabled (deprecated by MCP but still
      // used by current clients such as Claude and Cursor); it is rate-limited
      // per IP in src/proxy.ts.
      mcp({
        loginPage: "/auth/sign-in",
        consentPage: "/auth/mcp-consent",
        resource: mcpResourceUrl(),
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        clientRegistrationDefaultApplicationType: "infer",
      }),
      organization({
        creatorRole: "owner",
        schema: {
          organization: {
            additionalFields: {
              mode: { type: "string", required: false, defaultValue: "team", input: false },
              // Wording for the tracked brand ("You" vs "Main brand") — see
              // features/aeo/lib/brand-voice.ts. Owner-editable in settings.
              brandVoice: { type: "string", required: false, defaultValue: "main", input: false },
            },
          },
        },
        sendInvitationEmail: async (data) => {
          const inviteLink = `${env.BETTER_AUTH_URL ?? env.NEXT_PUBLIC_APP_URL ?? "http://localhost:5173"}/auth/accept-invite?invitationId=${data.id}&email=${encodeURIComponent(data.email)}`;
          await sendTemplateEmail(data.email, "org-invitation", {
            inviterName: data.inviter.user.name,
            organizationName: data.organization.name,
            inviteUrl: inviteLink,
          });
        },
      }),
      nextCookies(), // must stay last: applies Set-Cookie in server actions
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
