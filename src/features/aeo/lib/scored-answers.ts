import { type SQL, sql } from "drizzle-orm";
import { aeoCitations, aeoLlmResponses, aeoVisibilityRuns } from "@/lib/db/schema";

/**
 * SQL predicates that keep sample (simulated = 1) and failed/skipped engine
 * rows out of visibility scores, trends, share of voice and citation counts.
 *
 * Read-time only: stored avg_visibility values are never rewritten (no
 * backfill). The outer run columns are qualified explicitly: inside the
 * subquery an unqualified "id" would resolve to aeo_llm_responses.id.
 * Scores are recomputed from the per-engine rows instead, which
 * gives identical numbers for runs whose engines all answered for real.
 */

const NOT_FAILED_OR_SKIPPED = sql`(${aeoLlmResponses.providerRoute} is null or (${aeoLlmResponses.providerRoute} not like 'failed:%' and ${aeoLlmResponses.providerRoute} not like 'skipped:%'))`;

/** Condition on aeo_llm_responses: this row is a real, scored answer. */
export function scoredResponse(): SQL {
  return sql`(coalesce(${aeoLlmResponses.simulated}, 0) = 0 and ${NOT_FAILED_OR_SKIPPED})`;
}

/**
 * Condition on aeo_citations: the answer this citation came from (same run +
 * engine) is a real, scored answer. Citations without a matching response row
 * are kept (nothing says they are sample data).
 */
export function scoredCitation(): SQL {
  return sql`not exists (select 1 from ${aeoLlmResponses} where ${aeoLlmResponses.runId} = ${aeoCitations.runId} and ${aeoLlmResponses.model} = ${aeoCitations.model} and ${aeoLlmResponses.orgId} = ${aeoCitations.orgId} and not (coalesce(${aeoLlmResponses.simulated}, 0) = 0 and ${NOT_FAILED_OR_SKIPPED}))`;
}

/**
 * A run's visibility recomputed from its scored engine rows:
 * round(100 * mentions / scored answers), or NULL when no engine answered for
 * real (the run is then left out of averages instead of counting as 0%).
 */
export function scoredRunVisibility(): SQL<number | null> {
  return sql<
    number | null
  >`(select case when count(*) = 0 then null else round(100.0 * sum(case when ${aeoLlmResponses.mention} then 1 else 0 end) / count(*)) end from ${aeoLlmResponses} where ${aeoLlmResponses.runId} = "aeo_visibility_runs"."id" and ${aeoLlmResponses.orgId} = "aeo_visibility_runs"."org_id" and ${scoredResponse()})`;
}
