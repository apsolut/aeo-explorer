import { getTableColumns, getTableName } from "drizzle-orm";
import { type SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import * as schema from "@/lib/db/schema";

/**
 * Reflective tenant-table registry (kit infra, golden rule 1 — lib only).
 * ONE source of truth for "what is org-scoped data": the export bundle, the
 * hard-delete cascade completeness guard, and a future workspace merge all read
 * the SAME enumeration, so a new org table can never silently escape erasure,
 * export, or remap.
 *
 * Excludes `organization` itself by design — it is keyed by `id` and carries no
 * org column; consumers that need it (export, cascade) append it explicitly.
 */
export interface OrgScopedTable {
  name: string;
  table: SQLiteTable;
  orgColumn: SQLiteColumn;
}

export function orgScopedTables(): OrgScopedTable[] {
  const out: OrgScopedTable[] = [];
  for (const exported of Object.values(schema)) {
    if (!(exported instanceof SQLiteTable)) continue;
    // The barrel-wide union collapses column maps — index generically.
    const columns = getTableColumns(exported) as Record<string, SQLiteColumn | undefined>;
    const orgColumn = columns.orgId ?? columns.organizationId;
    if (!orgColumn) continue;
    out.push({ name: getTableName(exported), table: exported, orgColumn });
  }
  return out;
}

/**
 * Hard-delete order for org-scoped tables — `organization` is deleted LAST and
 * explicitly OUTSIDE this list. The order is FK-safe today (member/invitation
 * cascade off `organization`; domain tables carry plain text `org_id` with no
 * `.references()`) and stays safe if a future table adds
 * `.references(organization.id)` without a cascade, since `organization` is
 * always last.
 *
 * Two guard tests pin completeness from both ends, so a new org table can't
 * silently escape erasure: (1) this list === `orgScopedTables()` names (the
 * const can't drift from the reflected schema); (2) the `rows{}` keys actually
 * returned by `hardDeleteOrgCore` === this list + `organization` (a forgotten
 * `tx.delete()` produces a missing key and fails loudly).
 */
export const ORG_HARD_DELETE_ORDER = [
  // AEO tables first (data/dependent, FK-order safe even without DB FKs)
  "aeo_citations",
  "aeo_llm_responses",
  "aeo_visibility_runs",
  "aeo_queries",
  "aeo_competitors",
  "aeo_ai_configs",
  // legacy domain
  "notes",
  "chat_messages",
  "chat_threads",
  "notifications",
  "confirmation_tokens",
  "usage_events",
  "external_batches",
  "invitation",
  "member",
  "audit_events",
  "jobs",
] as const;

/**
 * Every column that references `member.id` — the camelCase TS property key
 * ending in `MemberId` (case-insensitive, so the bare `chat_threads.memberId`
 * is caught too). A future workspace merge remaps each of these from the source
 * member to the surviving member; a guard test pins the known set so a new
 * member-referencing column forces a deliberate "did the merge learn about
 * you?" decision.
 *
 * MATCHES THE PROPERTY KEY, not `col.name`'s snake form: under table-level
 * `casing: "snake_case"` WITHOUT an explicit `.name()`, drizzle's `col.name`
 * returns the camelCase property (the snake conversion happens only at SQL
 * generation), so a `.endsWith("member_id")` test would match nothing.
 *
 * KNOWN LIMITATION: a member FK named differently (e.g. `ownerId`,
 * `assigneeId`) escapes this enumeration — the merge author must double-check.
 * `chat_messages` is correctly excluded (it has `threadId`, not a member fk).
 */
export function memberFkColumns(): string[] {
  const out: string[] = [];
  for (const exported of Object.values(schema)) {
    if (!(exported instanceof SQLiteTable)) continue;
    const tableName = getTableName(exported);
    const cols = getTableColumns(exported) as Record<string, SQLiteColumn>;
    for (const prop of Object.keys(cols)) {
      if (/memberId$/i.test(prop)) out.push(`${tableName}.${prop}`);
    }
  }
  return out.sort();
}
