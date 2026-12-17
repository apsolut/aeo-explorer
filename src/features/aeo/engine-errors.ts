import "server-only";

import { and, count, desc, eq, like, or, type SQL } from "drizzle-orm";

import * as schema from "@/lib/db/schema";
import type { AppContext } from "@/lib/tenancy/context";
import { getOrgDb } from "@/lib/tenancy/db";

import {
  engineOutcome,
  FAILED_ROUTE_PREFIX,
  outcomeReason,
  SKIPPED_ROUTE_PREFIX,
} from "./lib/engine-outcome";

/**
 * Recent engine failures/skips for workspace admins (Settings → AI accounts).
 * A failed or skipped engine is stored as a response row whose provider_route
 * starts with "failed:" / "skipped:" (see lib/engine-outcome.ts). The reason is
 * already sanitized at write time; it is redacted again here defensively.
 */

export const ENGINE_ERRORS_PAGE_SIZE = 10;

export type EngineErrorKind = "failed" | "skipped";

export interface EngineErrorFilters {
  /** 1-based page. */
  page?: number;
  kind?: EngineErrorKind | "all";
  /** Engine label, e.g. "gpt-5.5". */
  model?: string | null;
}

export interface EngineErrorRow {
  id: string;
  runId: string;
  queryId: string | null;
  prompt: string | null;
  model: string;
  kind: EngineErrorKind;
  /** Sanitized reason, e.g. "API key invalid or expired (HTTP 401 — …)". */
  reason: string;
  /** Run completion time, unix seconds. */
  at: number | null;
}

export interface EngineErrorsPage {
  rows: EngineErrorRow[];
  total: number;
  page: number;
  pageSize: number;
  pageCount: number;
  /** Engines that have at least one failed/skipped row (for the filter). */
  models: string[];
}

function unavailable(): SQL {
  return or(
    like(schema.aeoLlmResponses.providerRoute, `${FAILED_ROUTE_PREFIX}%`),
    like(schema.aeoLlmResponses.providerRoute, `${SKIPPED_ROUTE_PREFIX}%`),
  ) as SQL;
}

export async function getRecentEngineErrors(
  ctx: AppContext,
  filters: EngineErrorFilters = {},
): Promise<EngineErrorsPage> {
  const db = getOrgDb(ctx);
  const pageSize = ENGINE_ERRORS_PAGE_SIZE;
  const orgScope = eq(schema.aeoLlmResponses.orgId, ctx.org.id);

  const conditions: SQL[] = [orgScope, unavailable()];
  if (filters.kind === "failed") {
    conditions.push(like(schema.aeoLlmResponses.providerRoute, `${FAILED_ROUTE_PREFIX}%`));
  } else if (filters.kind === "skipped") {
    conditions.push(like(schema.aeoLlmResponses.providerRoute, `${SKIPPED_ROUTE_PREFIX}%`));
  }
  if (filters.model) conditions.push(eq(schema.aeoLlmResponses.model, filters.model));
  const where = and(...conditions);

  const empty: EngineErrorsPage = {
    rows: [],
    total: 0,
    page: 1,
    pageSize,
    pageCount: 1,
    models: [],
  };

  try {
    const [totalRow] = await db.select({ n: count() }).from(schema.aeoLlmResponses).where(where);
    const total = Number(totalRow?.n ?? 0);
    const pageCount = Math.max(1, Math.ceil(total / pageSize));
    const page = Math.min(Math.max(1, Math.floor(filters.page ?? 1)), pageCount);

    const rows = await db
      .select({
        id: schema.aeoLlmResponses.id,
        runId: schema.aeoLlmResponses.runId,
        model: schema.aeoLlmResponses.model,
        providerRoute: schema.aeoLlmResponses.providerRoute,
        simulated: schema.aeoLlmResponses.simulated,
        queryId: schema.aeoVisibilityRuns.queryId,
        prompt: schema.aeoVisibilityRuns.prompt,
        at: schema.aeoVisibilityRuns.completedAt,
      })
      .from(schema.aeoLlmResponses)
      .leftJoin(
        schema.aeoVisibilityRuns,
        and(
          eq(schema.aeoVisibilityRuns.id, schema.aeoLlmResponses.runId),
          eq(schema.aeoVisibilityRuns.orgId, ctx.org.id),
        ),
      )
      .where(where)
      .orderBy(desc(schema.aeoVisibilityRuns.completedAt), desc(schema.aeoLlmResponses.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    const modelRows = await db
      .selectDistinct({ model: schema.aeoLlmResponses.model })
      .from(schema.aeoLlmResponses)
      .where(and(orgScope, unavailable()))
      .orderBy(schema.aeoLlmResponses.model);

    return {
      rows: rows.map((r) => {
        const outcome = engineOutcome({ simulated: r.simulated, providerRoute: r.providerRoute });
        return {
          id: r.id,
          runId: r.runId,
          queryId: r.queryId ?? null,
          prompt: r.prompt ?? null,
          model: r.model,
          kind: outcome === "skipped" ? "skipped" : "failed",
          reason:
            outcomeReason(r.providerRoute) ||
            (outcome === "skipped" ? "skipped" : "provider error"),
          at: r.at != null ? Number(r.at) : null,
        };
      }),
      total,
      page,
      pageSize,
      pageCount,
      models: modelRows.map((m) => m.model),
    };
  } catch {
    // Missing column on an un-migrated database, etc. — never break the settings page.
    return empty;
  }
}
