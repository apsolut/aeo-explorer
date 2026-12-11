import "server-only";

import { headers } from "next/headers";

import { auth } from "@/lib/auth/auth";
import { isProtectedOrg } from "@/lib/config/protected-orgs";
import { db } from "@/lib/db/client";
import { recordAudit } from "@/lib/lifecycle/audit";
import {
  buildExportZip,
  gatherOrgExport,
  gatherTopicExport,
  type OrgExportBundle,
} from "@/lib/lifecycle/export";
import { can, resolveAppContextForUser } from "@/lib/tenancy";

/**
 * Synchronous workspace-archive download: the PRIMARY delivery path for the
 * full data export (export.json + per-table BOM'd CSVs in one zip). Streams
 * buildExportZip() directly — no R2, no email, no job queue — which is what
 * makes the legal pages' "export your data in-app at any time" claim true.
 *
 * Scopes:
 *  - (no params)      → full workspace: every org-scoped table + organization
 *  - ?topic=<name>    → the analytics slice for one topic; the reserved value
 *                       "(untagged)" selects queries with no topic
 *
 * Permission: org:update (owner/admin) — the full bundle contains member
 * emails, chat threads, and usage costs, never member-accessible. On the
 * protected showcase org, OWNER only: its chat threads and usage rows belong
 * to many visitors, and admin-granted testers must not dump them. Encrypted
 * BYOK key columns are redacted inside gather (see REDACTED_COLUMNS).
 */
export const maxDuration = 60;

function archiveFilename(orgSlug: string, scope: OrgExportBundle["scope"], now: Date): string {
  const safe = (s: string) =>
    String(s)
      .replace(/[^a-z0-9-]+/gi, "-")
      .replace(/^-+|-+$/g, "");
  const scopeSlug = scope === "full" ? "full" : `topic-${safe(scope.topic) || "untagged"}`;
  return `${safe(orgSlug)}_export_${scopeSlug}_${now.toISOString().slice(0, 10)}.zip`;
}

export async function GET(
  req: Request,
  routeCtx: { params: Promise<{ orgSlug: string }> },
): Promise<Response> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const { orgSlug } = await routeCtx.params;
  const resolution = await resolveAppContextForUser(
    { id: session.user.id, email: session.user.email, name: session.user.name },
    orgSlug,
  );
  if (!resolution.ok) return Response.json({ error: "Not found" }, { status: 404 });
  const ctx = resolution.ctx;

  if (!can(ctx.member.role, "org:update")) {
    return Response.json(
      { error: "Only workspace owners and admins can download the archive." },
      { status: 403 },
    );
  }
  if (isProtectedOrg(ctx.org.id) && ctx.member.role !== "owner") {
    // The showcase's chat threads and usage rows belong to many visitors.
    return Response.json(
      { error: "The showcase workspace archive is available to its owner only." },
      { status: 403 },
    );
  }

  const rawTopic = new URL(req.url).searchParams.get("topic");
  // Distinguish "param absent" (full export) from "param empty" (caller bug):
  // ?topic= silently falling through to a FULL workspace dump would be a
  // surprising over-delivery, even though the permission gate is identical.
  if (rawTopic !== null && rawTopic.trim() === "") {
    return Response.json({ error: "topic must not be empty." }, { status: 400 });
  }
  const topic = rawTopic;
  const now = new Date();

  await recordAudit({
    orgId: ctx.org.id,
    actorMemberId: ctx.member.id,
    action: "export.requested",
    target: topic ? `topic:${topic}` : "full",
  });

  let bundle: OrgExportBundle | null;
  try {
    bundle = topic
      ? await gatherTopicExport(db, ctx.org.id, topic, now)
      : await gatherOrgExport(db, ctx.org.id, now);
  } catch (err) {
    console.error(`[export:archive] gather failed org=${ctx.org.id}`, err);
    return Response.json({ error: "Export failed — please try again." }, { status: 500 });
  }
  if (!bundle) {
    return Response.json(
      { error: `No tracked prompts found for topic "${topic}".` },
      { status: 404 },
    );
  }

  const zip = buildExportZip(bundle);

  await recordAudit({
    orgId: ctx.org.id,
    actorMemberId: ctx.member.id,
    action: "export.completed",
    target: topic ? `topic:${topic}` : "full",
    meta: { bytes: zip.byteLength, rowCounts: bundle.rowCounts, scope: bundle.scope },
  });

  return new Response(new Uint8Array(zip), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${archiveFilename(orgSlug, bundle.scope, now)}"`,
      "Cache-Control": "no-store",
    },
  });
}
