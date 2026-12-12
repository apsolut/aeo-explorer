import { and, eq, isNull } from "drizzle-orm";
import { createMcpHandler } from "mcp-handler";
import { requireMcpAuth } from "@better-auth/mcp";
import { z } from "zod";

import { mcpToolDescription } from "@/features/mcp/catalog";
import { auth } from "@/lib/auth/auth";
import { mcpResourceUrl } from "@/lib/auth/create-auth";
import { isMcpDisabled } from "@/lib/auth/oauth-resume";
import { APP_VERSION } from "@/lib/config/version";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import {
  checkMcpFairUsage,
  checkMcpGlobalCalls,
  checkMcpIpBurst,
  checkMcpQuota,
} from "@/lib/showcase/enforce";
import { hashClientIp } from "@/lib/security/ip-hash";
import { capRows, getShowcaseLimits } from "@/lib/showcase/limits";
import { resolveAppContext } from "@/lib/tenancy/context";
import {
  getBrandMentions,
  getMonitorOverview,
  getVisibilityShare,
  listRecentCitations,
} from "@/features/aeo/queries";

/**
 * MCP endpoint: AI agents authenticate via OAuth (@better-auth/mcp plugin,
 * see create-auth.ts) and get READ-ONLY tools over the workspaces their
 * human belongs to. Design constraints (MCP access is scoped to the orgs the token holder belongs to):
 *  - read-only: no run-triggering, no writes — an agent can only look
 *  - tenancy: every tool resolves the caller's membership via
 *    resolveAppContext, exactly like app routes (404-shape on non-member)
 *  - rate-limited per user via the shared fixed-window limiter (Upstash in
 *    prod, fail-closed) so an agent loop hits 429s, not Turso
 *  - bounded outputs: summaries and LIMITed lists, never full exports
 *  - public showcase (SHOWCASE_LIMITS_ENABLED=true): tighter per-minute and
 *    per-day call caps plus a row cap per tool call, with a `limit` note in
 *    the payload when rows were dropped (src/lib/showcase/limits.ts)
 *  - fair usage: every tool that reads workspace data is a "question"; the
 *    showcase allows 4 per 7 days per user AND per hashed IP, then blocks for
 *    7 days (checkMcpFairUsage; list_workspaces is discovery, not a question)
 *  - demo caps (showcase only): a site-wide daily cap on tool calls across all
 *    visitors (checkMcpGlobalCalls, default 60/day); connection-flow caps live
 *    in src/proxy.ts (checkMcpConnectionCap)
 *  - burst: every MCP HTTP request (initialize, tools/list, probes) is capped
 *    per hashed IP before auth (checkMcpIpBurst)
 */

export const maxDuration = 55;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false } as const;

class McpToolError extends Error {}

async function throttle(userId: string): Promise<void> {
  const refused = await checkMcpQuota(userId);
  if (refused) throw new McpToolError(refused);
}

/** Site-wide daily call cap (showcase). Only reached by calls that passed every per-caller check. */
async function globalGate(): Promise<void> {
  const refused = await checkMcpGlobalCalls();
  if (refused) throw new McpToolError(refused);
}

/** Row cap per tool call (null = no showcase cap). */
function maxRows(): number | null {
  return getShowcaseLimits().maxAnswersPerResponse;
}

/**
 * Fair-usage "question" gate (see checkMcpFairUsage). Counted before any
 * workspace lookup so probing unknown slugs also uses up the allowance.
 */
async function askQuestion(userId: string, ipHash: string | null): Promise<void> {
  const refused = await checkMcpFairUsage(userId, ipHash);
  if (refused) throw new McpToolError(refused);
}

/** Uniform per-user throttle + fair-usage + tenancy resolution for org-scoped tools. */
async function orgContextFor(userId: string, ipHash: string | null, workspace: string) {
  await throttle(userId);
  await askQuestion(userId, ipHash);
  await globalGate();

  const [userRow] = await db
    .select({ id: schema.user.id, email: schema.user.email, name: schema.user.name })
    .from(schema.user)
    .where(eq(schema.user.id, userId))
    .limit(1);
  if (!userRow) throw new McpToolError("Unknown user.");

  const resolution = await resolveAppContext(db, userRow, workspace.trim());
  // Non-member indistinguishable from missing org (golden rule 10).
  if (!resolution.ok) throw new McpToolError(`No workspace "${workspace}" available to you.`);
  if (resolution.ctx.org.pendingDeletion) {
    throw new McpToolError(`Workspace "${workspace}" is scheduled for deletion.`);
  }
  return resolution.ctx;
}

function jsonContent(data: unknown) {
  return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] };
}

function errorContent(err: unknown) {
  const message = err instanceof McpToolError ? err.message : "Tool failed — try again later.";
  if (!(err instanceof McpToolError)) console.error("[mcp] tool error", err);
  return { content: [{ type: "text" as const, text: message }], isError: true };
}

const handler = requireMcpAuth(
  auth,
  async (req, claims) => {
    if (isMcpDisabled()) {
      return new Response("MCP disabled", { status: 503 });
    }
    // claims = the verified JWT access token: `sub` is the user id, `scope`
    // the granted scopes. Scopes are OIDC-only today and do NOT gate tools.
    // Membership via resolveAppContext is the authorization. Do not add a
    // write/run tool without checking claims.scope first.
    const userId = typeof claims.sub === "string" ? claims.sub : "";
    if (!userId) {
      return new Response("Unauthorized", { status: 401 });
    }
    // Keyed hash of the caller's IP (never the raw address) for the fair-usage cap.
    const ipHash = await hashClientIp(req.headers);

    return createMcpHandler(
      (server) => {
        server.registerTool(
          "list_workspaces",
          {
            description: mcpToolDescription("list_workspaces"),
            annotations: READ_ONLY,
          },
          async () => {
            try {
              await throttle(userId);
              await globalGate();
              const rows = await db
                .select({
                  slug: schema.organization.slug,
                  name: schema.organization.name,
                  role: schema.member.role,
                  mode: schema.organization.mode,
                })
                .from(schema.member)
                .innerJoin(
                  schema.organization,
                  eq(schema.member.organizationId, schema.organization.id),
                )
                .where(and(eq(schema.member.userId, userId), isNull(schema.organization.deletedAt)))
                .limit(50);
              const capped = capRows(rows, maxRows());
              return jsonContent(
                capped.limit ? { workspaces: capped.rows, limit: capped.limit } : capped.rows,
              );
            } catch (err) {
              return errorContent(err);
            }
          },
        );

        server.registerTool(
          "visibility_overview",
          {
            description: mcpToolDescription("visibility_overview"),
            inputSchema: z.object({
              workspace: z.string().describe("Workspace slug (from list_workspaces)"),
            }),
            annotations: READ_ONLY,
          },
          async ({ workspace }) => {
            try {
              const ctx = await orgContextFor(userId, ipHash, workspace);
              const [overview, share] = await Promise.all([
                getMonitorOverview(ctx),
                getVisibilityShare(ctx),
              ]);
              const capped = capRows(share, maxRows());
              return jsonContent({
                workspace: ctx.org.slug,
                overview,
                visibilityShare: capped.rows,
                ...(capped.limit ? { limit: capped.limit } : {}),
              });
            } catch (err) {
              return errorContent(err);
            }
          },
        );

        server.registerTool(
          "brand_mentions",
          {
            description: mcpToolDescription("brand_mentions"),
            inputSchema: z.object({
              workspace: z.string().describe("Workspace slug (from list_workspaces)"),
              days: z
                .number()
                .int()
                .min(1)
                .max(90)
                .optional()
                .describe("Window in days, default 30"),
            }),
            annotations: READ_ONLY,
          },
          async ({ workspace, days }) => {
            try {
              const ctx = await orgContextFor(userId, ipHash, workspace);
              const mentions = await getBrandMentions(ctx, days ?? 30);
              const capped = capRows(mentions, maxRows());
              return jsonContent({
                workspace: ctx.org.slug,
                days: days ?? 30,
                mentions: capped.rows,
                ...(capped.limit ? { limit: capped.limit } : {}),
              });
            } catch (err) {
              return errorContent(err);
            }
          },
        );

        server.registerTool(
          "recent_citations",
          {
            description: mcpToolDescription("recent_citations"),
            inputSchema: z.object({
              workspace: z.string().describe("Workspace slug (from list_workspaces)"),
              limit: z.number().int().min(1).max(20).optional().describe("Max rows, default 10"),
            }),
            annotations: READ_ONLY,
          },
          async ({ workspace, limit }) => {
            try {
              const ctx = await orgContextFor(userId, ipHash, workspace);
              const citations = await listRecentCitations(ctx, Math.min(limit ?? 10, 20));
              const capped = capRows(citations, maxRows());
              return jsonContent({
                workspace: ctx.org.slug,
                citations: capped.rows,
                ...(capped.limit ? { limit: capped.limit } : {}),
              });
            } catch (err) {
              return errorContent(err);
            }
          },
        );
      },
      {
        serverInfo: { name: "aeo-explorer", version: APP_VERSION },
        instructions:
          "Read-only AEO Explorer tools. Start with list_workspaces, then pass a workspace slug to the other tools.",
      },
    )(req);
  },
  // Audience must equal mcp({ resource }) in create-auth.ts.
  { resource: mcpResourceUrl() },
);

/** JSON-RPC shaped refusal so MCP clients can show the message. */
function refusal(status: number, message: string, retryAfterSec?: number) {
  return new Response(
    JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        ...(retryAfterSec ? { "Retry-After": String(retryAfterSec) } : {}),
      },
    },
  );
}

function withKillSwitch(inner: typeof handler) {
  return async (req: Request) => {
    if (isMcpDisabled()) return new Response("MCP disabled", { status: 503 });
    // Burst protection for every MCP request (also initialize / tools/list /
    // unauthenticated probes), per hashed IP, before any auth or DB work.
    try {
      const burst = await checkMcpIpBurst(await hashClientIp(req.headers));
      if (burst) return refusal(429, burst.message, burst.retryAfterSec);
    } catch (err) {
      // Limiter misconfigured or down in production: fail closed.
      console.error("[mcp] burst limiter unavailable", err);
      return refusal(503, "MCP is temporarily unavailable. Try again later.", 60);
    }
    return inner(req);
  };
}

export function OPTIONS() {
  if (isMcpDisabled()) return new Response("MCP disabled", { status: 503 });
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization, mcp-protocol-version",
      "Access-Control-Max-Age": "86400",
    },
  });
}

export const GET = withKillSwitch(handler);
export const POST = withKillSwitch(handler);
export const DELETE = withKillSwitch(handler);
