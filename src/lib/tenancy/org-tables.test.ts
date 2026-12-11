import { getTableName } from "drizzle-orm";
import { getTableConfig, type SQLiteColumn } from "drizzle-orm/sqlite-core";
import { describe, expect, it } from "vitest";
import { memberFkColumns, orgScopedTables } from "./org-tables";

/**
 * Executable hygiene guards (CLAUDE.md C§4.2 — "constraints ship as executable
 * checks, not prose"). These reflect the live schema barrel, so the rules can't
 * silently rot as tables are added.
 */
describe("tenancy reflection guards", () => {
  it("knows every member-fk column (so a future workspace merge remaps them all)", () => {
    // Property-key match on /memberId$/i — catches the bare chat_threads.memberId
    // too. chat_messages is intentionally absent (it has threadId, not a member
    // fk). A new member-referencing column fails here until the merge author
    // adds it, forcing a deliberate "did the remap learn about you?" decision.
    expect(memberFkColumns()).toEqual([
      "audit_events.actorMemberId",
      "chat_threads.memberId",
      "notes.createdByMemberId",
      "notifications.recipientMemberId",
    ]);
  });

  // Unique indexes that INTENTIONALLY omit the org column — globally-unique by
  // construction, not per-tenant. Adding a third requires editing this set; the
  // friction is the point (golden rule 10: per-tenant uniqueness by default).
  const GLOBAL_UNIQUE_ALLOWLIST = new Set([
    "jobs_idempotency_key_idx", // dedupe keys are already string-namespaced by org
    "confirmation_tokens_hash_idx", // a sha256 token hash is globally unique
  ]);

  it("per-tenant uniqueness: every unique index on an org-scoped table includes the org column", () => {
    for (const { table, orgColumn } of orgScopedTables()) {
      const { indexes, uniqueConstraints } = getTableConfig(table);
      for (const ix of indexes) {
        if (!ix.config.unique) continue;
        if (GLOBAL_UNIQUE_ALLOWLIST.has(ix.config.name)) continue;
        const cols = ix.config.columns.map((c) => (c as SQLiteColumn).name);
        expect(cols, `${ix.config.name} must include the org column`).toContain(orgColumn.name);
      }
      // Inline .unique() can't be org-scoped — force an explicit uniqueIndex.
      expect(
        uniqueConstraints,
        `unexpected inline .unique() on ${getTableName(table)} — use an org-scoped uniqueIndex`,
      ).toHaveLength(0);
    }
  });
});
