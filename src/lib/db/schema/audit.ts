import { createId } from "@paralleldrive/cuid2";
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Thin audit log (blueprint Phase 9b, register: org security events —
 * member/role/billing changes, exports, deletions). Control-plane table:
 * written and read only inside lib/. Rows are org-scoped and removed with the
 * org's hard-delete cascade (zero-rows guarantee); terminal lifecycle events
 * are additionally logged to stdout so evidence outlives the org.
 */
export const auditEvents = sqliteTable(
  "audit_events",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text().notNull(),
    /** Acting member (null for system/job actors). */
    actorMemberId: text(),
    action: text().notNull(), // AuditAction union, e.g. "org.deletion_requested"
    target: text(), // e.g. an org/member/resource id
    meta: text({ mode: "json" }).$type<Record<string, unknown> | null>(),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [index("audit_events_org_created_idx").on(t.orgId, t.createdAt)],
);

export type AuditEvent = typeof auditEvents.$inferSelect;
export type NewAuditEvent = typeof auditEvents.$inferInsert;
