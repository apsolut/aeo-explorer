import { createId } from "@paralleldrive/cuid2";
import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Single-use, expiring confirmation tokens for high-stakes actions (kit infra).
 * The RAW token is NEVER stored — only its sha256 hash; the raw value lives only
 * in the emailed confirm link. orgId is nullable (set for workspace actions,
 * null for future account-level ones) and carries the cascade-purge index.
 */
export const confirmationTokens = sqliteTable(
  "confirmation_tokens",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => createId()),
    orgId: text(),
    userId: text().notNull(),
    /** A ConfirmActionKey (see lib/confirm-actions/types). */
    action: text().notNull(),
    params: text({ mode: "json" }).$type<Record<string, unknown>>().notNull(),
    /** sha256(rawToken) hex — the raw token is never persisted. */
    tokenHash: text().notNull(),
    expiresAt: integer({ mode: "timestamp" }).notNull(),
    /** null until consumed — the single-use arbiter. */
    consumedAt: integer({ mode: "timestamp" }),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("confirmation_tokens_hash_idx").on(t.tokenHash),
    index("confirmation_tokens_org_idx").on(t.orgId, t.createdAt),
  ],
);

export type ConfirmationToken = typeof confirmationTokens.$inferSelect;
