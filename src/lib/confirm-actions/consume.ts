import { and, eq, gt, isNull } from "drizzle-orm";
import { type Db, db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { getConfirmRegistration } from "./registry";
import { hashToken } from "./token";
import type { ConfirmActionKey } from "./types";

export type ConsumeOutcome = { outcome: "invalid" } | { outcome: "executed"; redirectTo?: string };

/**
 * Validate + single-use claim + dispatch + audit, all in ONE transaction:
 *  - the claim is an atomic guarded UPDATE (consumed_at WHERE unconsumed AND
 *    unexpired) so a concurrent replay/prefetch claims 0 rows = no-op (rules 6/7/10);
 *  - the session match (when a session is present) is PART OF the WHERE, so a
 *    forwarded link opened by a different session claims 0 rows and never BURNS
 *    the owner's token;
 *  - the handler runs inside the same tx, so a handler throw ROLLS BACK the
 *    claim — the token stays usable for a retry rather than being silently spent.
 * Failures are generic ("invalid") and never leak whether the token was expired,
 * used, unknown, or not-yours.
 */
export async function consumeConfirmation(
  rawToken: string,
  sessionUserId: string | null,
  database: Db = db,
): Promise<ConsumeOutcome> {
  const now = new Date();
  const hash = hashToken(rawToken);
  try {
    return await database.transaction(async (tx) => {
      const claimed = await tx
        .update(schema.confirmationTokens)
        .set({ consumedAt: now })
        .where(
          and(
            eq(schema.confirmationTokens.tokenHash, hash),
            isNull(schema.confirmationTokens.consumedAt),
            gt(schema.confirmationTokens.expiresAt, now),
            sessionUserId ? eq(schema.confirmationTokens.userId, sessionUserId) : undefined,
          ),
        )
        .returning();
      const row = claimed[0];
      if (!row) return { outcome: "invalid" as const };

      const reg = getConfirmRegistration(row.action as ConfirmActionKey);
      const result = await reg.handler(row.params as never, {
        db: tx,
        userId: row.userId,
        orgId: row.orgId,
      });
      if (row.orgId) {
        await tx.insert(schema.auditEvents).values({
          orgId: row.orgId,
          actorMemberId: null,
          action: "confirm.consumed",
          target: row.action,
          meta: { tokenId: row.id },
        });
      }
      return { outcome: "executed" as const, redirectTo: result.redirectTo };
    });
  } catch (err) {
    // The handler/audit failed — the tx rolled back, so the token is NOT consumed
    // and the action can be retried with the same link.
    console.error("confirm action handler failed (token not consumed)", err);
    return { outcome: "invalid" };
  }
}
