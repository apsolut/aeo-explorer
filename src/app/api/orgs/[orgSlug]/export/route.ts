import "server-only";

import { headers } from "next/headers";

import { exportFilename, toCsv, withBom } from "@/features/aeo/lib/csv";
import { resolveDashboardRange } from "@/features/aeo/lib/constants";
import { classifySourceHost, isProviderRedirect } from "@/features/aeo/lib/source-channels";
import {
  getAnswerRows,
  getBrandTable,
  getCitedSources,
  getMentionRows,
  getTopicBreakdown,
} from "@/features/aeo/report-queries";
import { auth } from "@/lib/auth/auth";
import { resolveAppContextForUser } from "@/lib/tenancy";

/**
 * CSV export for the analytics reports.
 *
 * Distinct from the GDPR account export in lib/lifecycle: that ships the org's
 * whole record set as a zip; this is the "Export" button on a table the user is
 * currently looking at, and it honours the same window and filters the page is
 * showing so the file matches the screen.
 */

const DATASETS = ["brands", "sources", "topics", "mentions", "answers"] as const;
type Dataset = (typeof DATASETS)[number];

function isDataset(value: string | null): value is Dataset {
  return !!value && (DATASETS as readonly string[]).includes(value);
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

  const url = new URL(req.url);
  const dataset = url.searchParams.get("dataset");
  if (!isDataset(dataset)) {
    return Response.json(
      { error: `dataset must be one of: ${DATASETS.join(", ")}` },
      { status: 400 },
    );
  }

  const range = resolveDashboardRange(url.searchParams.get("range"));
  const filters = {
    model: url.searchParams.get("model"),
    queryId: url.searchParams.get("queryId"),
    owned: url.searchParams.get("owned"),
    topic: url.searchParams.get("topic"),
    entityId: url.searchParams.get("entity"),
  };

  let csv = "";
  try {
    if (dataset === "brands") {
      const rows = await getBrandTable(ctx, range.days, filters);
      csv = toCsv(
        rows.map((r) => ({
          brand: r.label,
          entity_id: r.entityId,
          is_main_brand: r.isOwned ? "yes" : "no",
          mentions: r.mentions,
          previous_mentions: r.prevMentions,
          change: r.change,
          share_percent: r.share,
          engines: r.models,
          prompts: r.queries,
          first_seen: r.firstSeen,
          last_seen: r.lastSeen,
        })),
        [
          "brand",
          "entity_id",
          "is_main_brand",
          "mentions",
          "previous_mentions",
          "change",
          "share_percent",
          "engines",
          "prompts",
          "first_seen",
          "last_seen",
        ],
      );
    } else if (dataset === "sources") {
      const rows = await getCitedSources(ctx, range.days, filters);
      csv = toCsv(
        rows.map((r) => ({
          domain: r.domain,
          sample_url: r.sampleUrl,
          channel: classifySourceHost(r.domain),
          provider_redirect: isProviderRedirect(r.sampleUrl ?? "") ? "yes" : "no",
          citations: r.citations,
          main_brand: r.owned,
          competitors: r.competitors,
          share_percent: r.share,
          engines: r.models.join(" | "),
          last_seen: r.lastSeen,
        })),
        [
          "domain",
          "sample_url",
          "channel",
          "provider_redirect",
          "citations",
          "main_brand",
          "competitors",
          "share_percent",
          "engines",
          "last_seen",
        ],
      );
    } else if (dataset === "mentions") {
      const rows = await getMentionRows(ctx, range.days, filters);
      csv = toCsv(
        rows.map((r) => ({
          date: r.date,
          prompt: r.prompt,
          topic: r.topic,
          brand: r.brand,
          is_main_brand: r.isOwned ? "yes" : "no",
          engine: r.model,
          provider_route: r.providerRoute,
          snippet: r.snippet,
          simulated: r.simulated ? "yes" : "no",
        })),
        [
          "date",
          "prompt",
          "topic",
          "brand",
          "is_main_brand",
          "engine",
          "provider_route",
          "snippet",
          "simulated",
        ],
      );
    } else if (dataset === "answers") {
      const rows = await getAnswerRows(ctx, range.days, filters);
      csv = toCsv(
        rows.map((r) => ({
          date: r.date,
          prompt: r.prompt,
          topic: r.topic,
          engine: r.engine,
          provider_model: r.providerModel,
          provider_route: r.providerRoute,
          mentioned: r.mention ? "yes" : "no",
          brands_named: r.brandsNamed,
          latency_ms: r.latencyMs,
          simulated: r.simulated ? "yes" : "no",
          source_domains: r.sourceDomains,
          answer_text: r.answerText,
        })),
        [
          "date",
          "prompt",
          "topic",
          "engine",
          "provider_model",
          "provider_route",
          "mentioned",
          "brands_named",
          "latency_ms",
          "simulated",
          "source_domains",
          "answer_text",
        ],
      );
    } else {
      const rows = await getTopicBreakdown(ctx, range.days);
      csv = toCsv(
        rows.map((r) => ({
          topic: r.topic,
          prompts: r.queries,
          checks: r.runs,
          avg_visibility_percent: r.avgVisibility,
          main_brand_mentions: r.ownedCitations,
          total_mentions: r.totalCitations,
          share_of_voice_percent: r.ownedShare,
        })),
        [
          "topic",
          "prompts",
          "checks",
          "avg_visibility_percent",
          "main_brand_mentions",
          "total_mentions",
          "share_of_voice_percent",
        ],
      );
    }
  } catch {
    return Response.json({ error: "Export failed" }, { status: 500 });
  }

  // BOM at the response boundary: Excel reads UTF-8 comma CSVs correctly only
  // with it, and it is invisible to every other consumer.
  return new Response(withBom(csv), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${exportFilename(dataset, orgSlug, range.key)}"`,
      "Cache-Control": "no-store",
    },
  });
}
