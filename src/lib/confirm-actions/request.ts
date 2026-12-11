import { defaults } from "@/lib/config/defaults";
import "server-only";

import { env } from "@/lib/config/env";
import { type Db, db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { sendTemplateEmail } from "@/lib/email/send";
import { recordAudit } from "@/lib/lifecycle/audit";
import { getConfirmRegistration } from "./registry";
import { generateToken, hashToken } from "./token";
import type { ConfirmActionKey, ConfirmActionParams } from "./types";

/**
 * Arm a confirmed action: persist a single-use token (hash only) FIRST, then
 * best-effort email the owner an exact-consequences confirm link. The email is
 * best-effort — a transport failure never loses the request (the token row
 * persisted), and the raw token rides only in the link, never the DB or logs.
 */
export async function requestConfirmedAction<K extends ConfirmActionKey>(
  input: {
    userId: string;
    email: string;
    orgId?: string | null;
    action: K;
    params: ConfirmActionParams[K];
    ttlMs?: number;
  },
  database: Db = db,
): Promise<void> {
  const reg = getConfirmRegistration(input.action);
  const ttl = input.ttlMs ?? reg.ttlMs ?? defaults.confirmActions.tokenTtlMs;
  const orgId = input.orgId ?? null;
  const raw = generateToken();

  await database.insert(schema.confirmationTokens).values({
    orgId,
    userId: input.userId,
    action: input.action,
    params: input.params,
    tokenHash: hashToken(raw),
    expiresAt: new Date(Date.now() + ttl),
  });
  if (orgId) {
    await recordAudit(
      { orgId, actorMemberId: null, action: "confirm.requested", target: input.action },
      database,
    );
  }

  try {
    const { headline, detail } = reg.describe(input.params);
    await sendTemplateEmail(input.email, "confirm-action", {
      headline,
      detail,
      confirmUrl: `${env.NEXT_PUBLIC_APP_URL}/confirm/${raw}`,
      expiresInMinutes: Math.round(ttl / 60_000),
    });
  } catch (err) {
    console.error("confirm-action email failed", err);
  }
}
