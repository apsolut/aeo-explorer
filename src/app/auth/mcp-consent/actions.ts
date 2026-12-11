"use server";

import { headers } from "next/headers";
import { eq } from "drizzle-orm";

import { auth } from "@/lib/auth/auth";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

export type ConsentDecisionResult =
  | { ok: true; redirectURI: string }
  | { ok: false; error: string };

function verificationUserId(value: string): string | null {
  try {
    const parsed = JSON.parse(value) as { userId?: unknown };
    return typeof parsed.userId === "string" && parsed.userId.length > 0 ? parsed.userId : null;
  } catch {
    return null;
  }
}

/**
 * P1-1: bind consent to the session user before Better Auth's /oauth2/consent
 * (the plugin does not). Server action supplies CSRF (same-origin) that the
 * previous client fetch to /api/auth/oauth2/consent did not.
 */
export async function decideMcpConsent(input: {
  accept: boolean;
  consentCode: string;
}): Promise<ConsentDecisionResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return { ok: false, error: "You must be signed in." };

  const consentCode = input.consentCode.trim();
  if (!consentCode) return { ok: false, error: "Missing authorization request." };

  const [row] = await db
    .select({
      value: schema.verification.value,
      expiresAt: schema.verification.expiresAt,
    })
    .from(schema.verification)
    .where(eq(schema.verification.identifier, consentCode))
    .limit(1);
  if (!row) return { ok: false, error: "Authorization request expired. Try connecting again." };
  if (row.expiresAt && row.expiresAt < new Date()) {
    return { ok: false, error: "Authorization request expired. Try connecting again." };
  }
  const ownerId = verificationUserId(row.value);
  if (!ownerId || ownerId !== session.user.id) {
    return { ok: false, error: "This authorization request belongs to another account." };
  }

  try {
    const result = await auth.api.oAuthConsent({
      body: { accept: input.accept, consent_code: consentCode },
      headers: await headers(),
    });
    const redirectURI =
      result && typeof result === "object" && "redirectURI" in result
        ? String((result as { redirectURI?: string }).redirectURI ?? "")
        : "";
    if (!redirectURI) {
      return { ok: false, error: "Could not complete authorization. Try signing in again." };
    }
    return { ok: true, redirectURI };
  } catch {
    return { ok: false, error: "Could not complete authorization. Try again." };
  }
}
