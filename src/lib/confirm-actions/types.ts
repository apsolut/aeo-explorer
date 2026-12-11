import type { Db } from "@/lib/db/client";

/** The drizzle transaction handle (consumeConfirmation runs handlers inside a tx). */
type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * Confirmed-action keys + params (kit infra). FEATURES extend this map from
 * their own confirm.ts via declaration merging — lib never imports features
 * (mirrors JobPayloads):
 *
 *   declare module "@/lib/confirm-actions/types" {
 *     interface ConfirmActionParams { "org.merge": { sourceOrgId: string; targetOrgId: string } }
 *   }
 *   registerConfirmAction("org.merge", { handler, describe, ttlMs });
 */
export interface ConfirmActionParams {
  /** Kit test action — drives the confirm-actions suite. */
  "test.echo": { message: string };
  /** Kit test action — a handler that throws (exercises the rollback path). */
  "test.throw": { message: string };
}

export type ConfirmActionKey = keyof ConfirmActionParams;

export interface ConfirmContext {
  /** Runs inside the consume transaction — a handler throw rolls back the claim. */
  db: Db | Transaction;
  /** The user who requested the action (bound to the token, re-checked at consume). */
  userId: string;
  /** null for account-level actions. */
  orgId: string | null;
}

/** Runs ON CONFIRM — re-authorize against live state here. */
export type ConfirmHandler<K extends ConfirmActionKey> = (
  params: ConfirmActionParams[K],
  ctx: ConfirmContext,
) => Promise<{ redirectTo?: string }>;

/** PURE — builds the exact "here's what will happen" copy for the email + page. */
export type ConfirmDescribe<K extends ConfirmActionKey> = (params: ConfirmActionParams[K]) => {
  headline: string;
  detail: string;
};

export interface ConfirmRegistration<K extends ConfirmActionKey> {
  handler: ConfirmHandler<K>;
  describe: ConfirmDescribe<K>;
  /** Override the default token TTL for this action. */
  ttlMs?: number;
}
