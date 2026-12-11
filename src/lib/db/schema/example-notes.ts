import { createId } from "@paralleldrive/cuid2";
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Fixed, domain-neutral category set for the example notes feature (declared
 * here so it deletes with the feature — never in lib/config). Modeled like
 * `status`: type-level + zod enforced, no SQLite CHECK constraint.
 */
export const NOTE_CATEGORIES = ["general", "meeting", "idea", "task", "reference"] as const;
export type NoteCategory = (typeof NOTE_CATEGORIES)[number];

/**
 * EXAMPLE FEATURE TABLE (features/example-notes) — delete with the feature.
 * Demonstrates the domain-table rules: org_id + index (rule 8), ownership via
 * member_id (not user_id — history survives a member leaving), cuid2 ids, and
 * rule 12 fields on the AI output columns (summary_model + summary_prompt_version).
 */
export const notes = sqliteTable(
  "notes",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text().notNull(),
    createdByMemberId: text().notNull(),
    title: text().notNull(),
    content: text().notNull(),
    category: text().$type<NoteCategory>().notNull().default("general"),
    /** Free-form organizing labels. JSON string[] — mirrors chat_threads.tags. */
    tags: text({ mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    status: text().$type<"ready" | "summarizing">().notNull().default("ready"),
    summary: text(),
    summaryModel: text(), // rule 12
    summaryPromptVersion: text(), // rule 12
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    updatedAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [index("notes_org_id_idx").on(t.orgId, t.createdAt)],
);

export type Note = typeof notes.$inferSelect;
