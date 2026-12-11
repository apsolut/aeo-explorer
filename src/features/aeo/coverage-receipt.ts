import "server-only";
import { and, count, eq, gte, sql } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import type { AppContext } from "@/lib/tenancy/context";
import { getOrgDb } from "@/lib/tenancy/db";
import { type CoverageReceipt, type CoverageRaw, buildCoverageReceipt } from "./lib/coverage";

/**
 * Coverage & methodology receipt for the Overview: what was actually checked
 * in the window, straight from the workspace's stored runs, answers and
 * citations. Every number is a COUNT over real rows; nothing is estimated.
 */
export async function getCoverageReceipt(ctx: AppContext, days: number): Promise<CoverageReceipt> {
  const db = getOrgDb(ctx);
  const orgId = ctx.org.id;
  const sinceSec = Math.floor(Date.now() / 1000) - Math.max(1, days) * 86400;

  const runWindow = and(
    eq(schema.aeoVisibilityRuns.orgId, orgId),
    gte(schema.aeoVisibilityRuns.completedAt, sinceSec),
  );

  const [runRows, engineRows, citeRows, queryRows] = await Promise.all([
    db
      .select({
        runs: count(),
        questions: sql<number>`count(distinct ${schema.aeoVisibilityRuns.queryId})`,
        lastAt: sql<number | null>`max(${schema.aeoVisibilityRuns.completedAt})`,
      })
      .from(schema.aeoVisibilityRuns)
      .where(runWindow),
    db
      .select({
        model: schema.aeoLlmResponses.model,
        answers: count(),
        simulated: sql<number>`sum(case when ${schema.aeoLlmResponses.simulated} then 1 else 0 end)`,
      })
      .from(schema.aeoLlmResponses)
      .innerJoin(
        schema.aeoVisibilityRuns,
        eq(schema.aeoLlmResponses.runId, schema.aeoVisibilityRuns.id),
      )
      .where(and(eq(schema.aeoLlmResponses.orgId, orgId), runWindow))
      .groupBy(schema.aeoLlmResponses.model),
    db
      .select({
        total: count(),
        withUrl: sql<number>`sum(case when coalesce(trim(${schema.aeoCitations.citationUrl}), '') <> '' then 1 else 0 end)`,
      })
      .from(schema.aeoCitations)
      .where(
        and(eq(schema.aeoCitations.orgId, orgId), gte(schema.aeoCitations.createdAt, sinceSec)),
      ),
    db
      .select({
        active: sql<number>`sum(case when ${schema.aeoQueries.isActive} then 1 else 0 end)`,
      })
      .from(schema.aeoQueries)
      .where(eq(schema.aeoQueries.orgId, orgId)),
  ]);

  const raw: CoverageRaw = {
    days,
    runs: Number(runRows[0]?.runs ?? 0),
    questionsChecked: Number(runRows[0]?.questions ?? 0),
    activeQuestions: Number(queryRows[0]?.active ?? 0),
    lastCheckAt: runRows[0]?.lastAt ? Number(runRows[0].lastAt) : null,
    engines: engineRows.map((r) => ({
      model: r.model,
      answers: Number(r.answers ?? 0),
      simulated: Number(r.simulated ?? 0),
    })),
    citations: Number(citeRows[0]?.total ?? 0),
    citationsWithUrl: Number(citeRows[0]?.withUrl ?? 0),
  };
  return buildCoverageReceipt(raw);
}
