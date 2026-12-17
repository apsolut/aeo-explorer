import { and, desc, eq } from "drizzle-orm";

import type { Db } from "@/lib/db/client";
import { aeoCitations, aeoLlmResponses, aeoVisibilityRuns } from "@/lib/db/schema";
import { pickCitationUrl } from "./lib/citation-urls";
import { computeVisibility, detectMentionedEntities } from "./lib/detect";
import { contextSnippet, entityTermsOf } from "./lib/mention-context";
import { isScoredAnswer } from "./lib/engine-outcome";

/**
 * Persisting one visibility run: the single implementation.
 *
 * This logic previously existed three times — the batch action, the
 * single-query action, and the scheduled/raw path — and had already drifted
 * (one logged detection failures, two swallowed them silently). It is the
 * product's core write path, so three copies meant three places for a
 * citation-attribution bug to hide.
 *
 * Deliberately NOT a "use server" module: it is called from server actions and
 * the jobs runner, and must never be reachable as a client action (SEC-21).
 */

export interface TrackedEntity {
  entityId: string;
  name: string;
  isOwned?: boolean;
  aliases?: string[];
  website?: string | null;
  matchCaseSensitive?: boolean;
}

export interface ModelResult {
  model: string;
  mention: boolean;
  snippet: string;
  latencyMs: number;
  simulated?: boolean;
  /** Resolved provider route, so a user can verify which engine answered. */
  providerModel?: string;
  /** How it was called: "openrouter" or "direct:<provider>". */
  providerRoute?: string;
}

/** Only real answers are scored; sample, failed and skipped engine rows are not. */
export function scoredResults<T extends { simulated?: boolean; providerRoute?: string | null }>(
  results: T[],
): T[] {
  return results.filter((r) => isScoredAnswer(r));
}

export interface PersistRunArgs {
  orgId: string;
  queryId: string;
  prompt: string;
  modelResults: ModelResult[];
  trackedComps: TrackedEntity[];
  ownedEntityId: string;
}

export interface PersistRunResult {
  runId: string | null;
  /** null when no engine produced a real answer (all sample/failed/skipped). */
  visibility: number | null;
  /** The prior run's score for this query, or null when this is the first. */
  previousVisibility: number | null;
}

/**
 * Upgrade each response's `mention` flag using full alias-aware detection.
 *
 * `getAeoLlmResponse` only does a cheap check against the brand's primary name,
 * so without this an answer that used an alias would count toward citations but
 * not toward the visibility score — the two numbers would disagree on the same
 * page. Mutates in place because the caller also persists these rows.
 */
export async function applyOwnedMentions(
  modelResults: ModelResult[],
  trackedComps: TrackedEntity[],
  ownedEntityId: string,
): Promise<void> {
  for (const mr of modelResults) {
    try {
      const detected = await detectMentionedEntities(mr.snippet || "", trackedComps);
      if (detected.includes(ownedEntityId)) mr.mention = true;
    } catch (e) {
      // Keep the cheap flag and carry on: one unparseable snippet must not
      // sink the batch. Logged because a run of these means the visibility
      // score is silently understating brand mentions.
      console.error("[aeo:detect] owned-mention detection failed for a response", e);
    }
  }
}

/** Citation rows for one model response — the owned brand plus any rivals named. */
async function citationRowsFor(
  mr: ModelResult,
  args: PersistRunArgs,
  runId: string,
  now: number,
): Promise<Array<Record<string, unknown>>> {
  const { orgId, queryId, trackedComps, ownedEntityId } = args;
  const rows: Array<Record<string, unknown>> = [];
  const detected = await detectMentionedEntities(mr.snippet || "", trackedComps);

  const ownedComp = trackedComps.find((c) => c.entityId === ownedEntityId);
  if (detected.includes(ownedEntityId) || mr.mention) {
    rows.push({
      orgId,
      runId,
      queryId,
      model: mr.model,
      entityId: ownedEntityId,
      isOwned: true,
      // The window around the mention, not the whole answer: the full text
      // already lives (uncapped) in aeo_llm_responses.responseText, and a
      // snippet that doesn't contain the brand reads as "no evidence".
      snippet: contextSnippet(mr.snippet || "", ownedComp ? entityTermsOf([ownedComp]) : []),
      citationUrl: pickCitationUrl(mr.snippet || "", ownedComp ?? { name: ownedEntityId }),
      createdAt: now,
    });
  }

  for (const entityId of detected) {
    if (entityId === ownedEntityId) continue;
    const comp = trackedComps.find((c) => c.entityId === entityId);
    if (!comp) continue; // untracked entity: no row rather than a guess
    rows.push({
      orgId,
      runId,
      queryId,
      model: mr.model,
      entityId: comp.entityId,
      isOwned: false,
      snippet: contextSnippet(mr.snippet || "", entityTermsOf([comp])),
      citationUrl: pickCitationUrl(mr.snippet || "", comp),
      createdAt: now,
    });
  }
  return rows;
}

/**
 * Write the run, its per-model responses and the detected citations in one
 * transaction, so a failure can't leave an orphaned run with no evidence.
 *
 * Reads the previous run's score BEFORE inserting, so the caller can raise a
 * drop alert against a baseline that the new row hasn't already replaced.
 */
export async function persistVisibilityRun(
  db: Db,
  args: PersistRunArgs,
): Promise<PersistRunResult> {
  const { orgId, queryId, prompt, modelResults } = args;

  await applyOwnedMentions(modelResults, args.trackedComps, args.ownedEntityId);
  // Sample / failed / skipped engines never count toward the score. A run in
  // which no engine answered for real stores NULL, so it is left out of
  // averages rather than recorded as 0%.
  const scored = scoredResults(modelResults);
  const visibility = scored.length > 0 ? computeVisibility(scored) : null;

  const [prevRun] = await db
    .select({ avgVisibility: aeoVisibilityRuns.avgVisibility })
    .from(aeoVisibilityRuns)
    .where(and(eq(aeoVisibilityRuns.orgId, orgId), eq(aeoVisibilityRuns.queryId, queryId)))
    .orderBy(desc(aeoVisibilityRuns.completedAt))
    .limit(1)
    .catch(() => [null as never]);
  const previousVisibility =
    prevRun?.avgVisibility != null ? Math.round(Number(prevRun.avgVisibility)) : null;

  const now = Math.floor(Date.now() / 1000);
  let runId: string | null = null;

  await db.transaction(async (tx) => {
    const [run] = await tx
      .insert(aeoVisibilityRuns)
      .values({
        orgId,
        queryId,
        prompt,
        status: "done",
        avgVisibility: visibility,
        completedAt: now,
      })
      .returning({ id: aeoVisibilityRuns.id });

    runId = run?.id ?? null;
    if (!run?.id) return;

    await tx.insert(aeoLlmResponses).values(
      modelResults.map((mr) => ({
        orgId,
        runId: run.id,
        model: mr.model,
        mention: mr.mention,
        responseText: mr.snippet,
        latencyMs: mr.latencyMs,
        simulated: mr.simulated ?? false,
        providerModel: mr.providerModel ?? null,
        providerRoute: mr.providerRoute ?? null,
      })),
    );

    const citations: Array<Record<string, unknown>> = [];
    for (const mr of modelResults) {
      // No citations from sample / failed / skipped rows: a template that names
      // the brand is not evidence that an engine recommended it.
      if (!isScoredAnswer(mr)) continue;
      try {
        citations.push(...(await citationRowsFor(mr, args, run.id, now)));
      } catch (e) {
        // One bad response loses only its own citations; the run and the other
        // models still commit. Logged: silent loss here understates the
        // headline share-of-voice number.
        console.error("[aeo:detect] citation build failed for a response", e);
      }
    }
    if (citations.length > 0) {
      await tx.insert(aeoCitations).values(citations as never);
    }
  });

  return { runId, visibility, previousVisibility };
}
