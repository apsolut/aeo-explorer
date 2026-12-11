import { createId } from "@paralleldrive/cuid2";
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/**
 * Chat tables per Annex A §3.5 — used by the flagship example (features/chat).
 * Standard domain rules: org_id + index, member ownership, cuid2 ids,
 * rule 12 fields (model + prompt_version) on every assistant turn.
 */
export const chatThreads = sqliteTable(
  "chat_threads",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text().notNull(),
    memberId: text().notNull(),
    title: text().notNull().default("New chat"),
    /** Free-form organizing labels shown in the thread list. JSON string[]. */
    tags: text({ mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    updatedAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [index("chat_threads_org_idx").on(t.orgId, t.updatedAt)],
);

export const chatMessages = sqliteTable(
  "chat_messages",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text().notNull(),
    threadId: text().notNull(),
    role: text().$type<"user" | "assistant">().notNull(),
    /** AI SDK UIMessage parts (text, tool calls) — rendered as-is on load. */
    parts: text({ mode: "json" }).$type<unknown[]>().notNull(),
    model: text(), // rule 12 (assistant turns)
    promptVersion: text(), // rule 12 (assistant turns)
    tokensIn: integer().notNull().default(0),
    tokensOut: integer().notNull().default(0),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [index("chat_messages_org_thread_idx").on(t.orgId, t.threadId, t.createdAt)],
);

export type ChatThread = typeof chatThreads.$inferSelect;
export type ChatMessage = typeof chatMessages.$inferSelect;
