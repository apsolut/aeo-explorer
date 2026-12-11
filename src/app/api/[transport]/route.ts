import { and, eq, isNull } from "drizzle-orm";
import { createMcpHandler } from "mcp-handler";
import { withMcpAuth } from "better-auth/plugins";
import { z } from "zod";

import { auth } from "@/lib/auth/auth";
import { isMcpDisabled } from "@/lib/auth/oauth-resume";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { resolveAppContext } from "@/lib/tenancy/context";
import {
  getBrandMentions,
  getMonitorOverview,
  getVisibilityShare,
  listRecentCitations,
} from "@/features/aeo/queries";

/**
 * MCP endpoint: AI agents authenticate via OAuth (better-auth mcp plugin,
 * see create-auth.ts) and get READ-ONLY tools over the workspaces their
 * human belongs to. Design constraints (MCP access is scoped to the orgs the token holder belongs to):
 *  - read-only: no run-triggering, no writes — an agent can only look
 *  - tenancy: every tool resolves the caller's membership via
 *    resolveAppContext, exactly like app routes (404-shape on non-member)
 *  - rate-limited per user via the shared fixed-window limiter (Upstash in
 *    prod, fail-closed) so an agent loop hits 429s, not Turso
 *  - bounded outputs: summaries and LIMITed lists, never full exports
 */

export const maxDuration = 55;

const MCP_CALLS_PER_MINUTE = 20;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false } as const;

class McpToolError extends Error {}

async function throttle(userId: string): Promise<void> {
  const allowed = await rateLimit(`mcp:${userId}`, {
    limit: MCP_CALLS_PER_MINUTE,
    windowMs: 60_000,
  });
  if (!allowed) throw new McpToolError("Rate limit exceeded — wait a minute and retry.");
}

/** Uniform per-user throttle + tenancy resolution for org-scoped tools. */
async function orgContextFor(userId: string, workspace: string) {
  await throttle(userId);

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

const handler = withMcpAuth(auth, (req, session) => {
  if (isMcpDisabled()) {
    return new Response("MCP disabled", { status: 503 });
  }
  // session = the OAuth access-token record: userId + granted scopes.
  // Scopes are OIDC-only today and do NOT gate tools. Membership via
  // resolveAppContext is the authorization. Do not add a write/run tool
  // without checking session.scopes first.
  const userId = session.userId;
  if (!userId) {
    return new Response("Unauthorized", { status: 401 });
  }

  return createMcpHandler(
    (server) => {
      server.registerTool(
        "list_workspaces",
        {
          description:
            "List the AEO Explorer workspaces the authenticated user belongs to. Use a workspace slug with the other tools.",
          annotations: READ_ONLY,
        },
        async () => {
          try {
            await throttle(userId);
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
            return jsonContent(rows);
          } catch (err) {
            return errorContent(err);
          }
        },
      );

      server.registerTool(
        "visibility_overview",
        {
          description:
            "AI-visibility overview for one workspace: monitored query counts, per-brand share of AI answers, run recency. Read-only summary.",
          inputSchema: z.object({
            workspace: z.string().describe("Workspace slug (from list_workspaces)"),
          }),
          annotations: READ_ONLY,
        },
        async ({ workspace }) => {
          try {
            const ctx = await orgContextFor(userId, workspace);
            const [overview, share] = await Promise.all([
              getMonitorOverview(ctx),
              getVisibilityShare(ctx),
            ]);
            return jsonContent({ workspace: ctx.org.slug, overview, visibilityShare: share });
          } catch (err) {
            return errorContent(err);
          }
        },
      );

      server.registerTool(
        "brand_mentions",
        {
          description:
            "Ranked brand/competitor mentions across AI answers in a workspace over the last N days (default 30). Read-only.",
          inputSchema: z.object({
            workspace: z.string().describe("Workspace slug (from list_workspaces)"),
            days: z.number().int().min(1).max(90).optional().describe("Window in days, default 30"),
          }),
          annotations: READ_ONLY,
        },
        async ({ workspace, days }) => {
          try {
            const ctx = await orgContextFor(userId, workspace);
            const mentions = await getBrandMentions(ctx, days ?? 30);
            return jsonContent({ workspace: ctx.org.slug, days: days ?? 30, mentions });
          } catch (err) {
            return errorContent(err);
          }
        },
      );

      server.registerTool(
        "recent_citations",
        {
          description:
            "Most recent sources cited by AI models when answering this workspace's monitored queries. Read-only, capped at 20.",
          inputSchema: z.object({
            workspace: z.string().describe("Workspace slug (from list_workspaces)"),
            limit: z.number().int().min(1).max(20).optional().describe("Max rows, default 10"),
          }),
          annotations: READ_ONLY,
        },
        async ({ workspace, limit }) => {
          try {
            const ctx = await orgContextFor(userId, workspace);
            const citations = await listRecentCitations(ctx, Math.min(limit ?? 10, 20));
            return jsonContent({ workspace: ctx.org.slug, citations });
          } catch (err) {
            return errorContent(err);
          }
        },
      );
    },
    {
      serverInfo: { name: "aeo-explorer", version: "1.0.0" },
      instructions:
        "Read-only AEO Explorer tools. Start with list_workspaces, then pass a workspace slug to the other tools.",
    },
  )(req);
});

function withKillSwitch(inner: typeof handler) {
  return (req: Request) => {
    if (isMcpDisabled()) return new Response("MCP disabled", { status: 503 });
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
