import "server-only";

import { type Db, db } from "@/lib/db/client";
import type { AppContext } from "./context";

export type OrgDb = Db;

/**
 * The isolation seam (blueprint §4, the reversibility contract).
 * v1: returns the shared Drizzle client UNCHANGED — it adds NO row-level scoping.
 * That means the per-query `eq(table.orgId, ctx.org.id)` WHERE clause is not
 * "defense in depth", it is the SOLE tenant boundary in v1. Every exported
 * feature query/mutation MUST carry it; the heuristic guard in
 * feature-org-scoping.test.ts fails a feature query file that runs a query
 * without referencing ctx.org.id (golden rule 2, C§4.2 executable-check).
 * Later: reads org.data_plane and, for dedicated orgs, resolves a cached
 * per-tenant client from the control plane — features never know the difference,
 * which is what makes per-tenant databases a config change, not a rewrite.
 * Control-plane tables (auth, org, member, billing, jobs, webhook_events,
 * external_batches, usage_events) are NEVER queried through this seam; they
 * stay on the control-plane client inside lib/.
 */
export function getOrgDb(
  // biome-ignore lint/correctness/noUnusedFunctionParameters: the ctx parameter IS the contract — the future data_plane resolution reads ctx.org
  ctx: AppContext,
): OrgDb {
  return db;
}
