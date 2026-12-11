import "server-only";

import { and, eq, ne } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { aeoQueries, organization } from "@/lib/db/schema";
import { type AeoCadence, defaultScanCadenceFromMetadata, parseOrgMetadata } from "./lib/constants";

/**
 * Workspace-level default scan schedule. Lives in the existing
 * `organization.metadata` JSON text column (Better Auth organization plugin),
 * so deploying this needs NO schema migration. Other metadata keys are kept.
 * `organization` is control-plane; in v1 it shares the db with aeo_queries.
 */

export async function readDefaultScanCadence(db: Db, orgId: string): Promise<AeoCadence> {
  const [row] = await db
    .select({ metadata: organization.metadata })
    .from(organization)
    .where(eq(organization.id, orgId))
    .limit(1);
  return defaultScanCadenceFromMetadata(row?.metadata ?? null);
}

/**
 * Save the workspace default and optionally apply it to every query in THIS org.
 * Metadata read-merge-write and the bulk query update run in one transaction;
 * the query update is always scoped by orgId (tenant isolation).
 */
export async function saveDefaultScanCadence(
  db: Db,
  orgId: string,
  cadence: AeoCadence,
  applyToAll: boolean,
): Promise<{ previous: AeoCadence; cadence: AeoCadence; updatedQueries: number }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ metadata: organization.metadata })
      .from(organization)
      .where(eq(organization.id, orgId))
      .limit(1);
    const meta = parseOrgMetadata(row?.metadata ?? null);
    const previous = defaultScanCadenceFromMetadata(meta);
    meta.defaultScanCadence = cadence;
    await tx
      .update(organization)
      .set({ metadata: JSON.stringify(meta) })
      .where(eq(organization.id, orgId));

    let updatedQueries = 0;
    if (applyToAll) {
      const changed = await tx
        .update(aeoQueries)
        .set({ cadence })
        .where(and(eq(aeoQueries.orgId, orgId), ne(aeoQueries.cadence, cadence)))
        .returning({ id: aeoQueries.id });
      updatedQueries = changed.length;
    }
    return { previous, cadence, updatedQueries };
  });
}

/** Count queries in this org whose cadence differs from `cadence` (for the settings summary). */
export async function countQueriesOnCadence(db: Db, orgId: string) {
  const rows = await db
    .select({ cadence: aeoQueries.cadence })
    .from(aeoQueries)
    .where(eq(aeoQueries.orgId, orgId));
  const byCadence: Record<string, number> = {};
  for (const r of rows) byCadence[r.cadence] = (byCadence[r.cadence] ?? 0) + 1;
  return { total: rows.length, byCadence };
}
