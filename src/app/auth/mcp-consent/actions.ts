"use server";

import { headers } from "next/headers";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";

import { auth } from "@/lib/auth/auth";
import { env } from "@/lib/config/env";

export type ConsentDecisionResult =
  | { ok: true; redirectURI: string }
  | { ok: false; error: string };

/**
 * Completes or denies an MCP authorization. The signed authorization query
 * (HMAC over the exact parameters, with expiry) is verified here and again by
 * Better Auth's /oauth2/consent, which binds the grant to the CURRENT session
 * user. The server action supplies CSRF protection (same-origin).
 */
export async function decideMcpConsent(input: {
  accept: boolean;
  oauthQuery: string;
}): Promise<ConsentDecisionResult> {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return { ok: false, error: "You must be signed in." };

  const oauthQuery = input.oauthQuery.replace(/^\?/, "").trim();
  if (!oauthQuery) return { ok: false, error: "Missing authorization request." };

  const secret = env.BETTER_AUTH_SECRET ?? "";
  let valid = false;
  try {
    valid = secret ? await verifyOAuthQueryParams(oauthQuery, secret) : false;
  } catch {
    valid = false;
  }
  if (!valid) {
    return { ok: false, error: "Authorization request expired. Try connecting again." };
  }

  try {
    const result = await auth.api.oauth2Consent({
      body: { accept: input.accept, oauth_query: oauthQuery },
      headers: await headers(),
    });
    const redirectURI =
      result && typeof result === "object" && "url" in result
        ? String((result as { url?: string }).url ?? "")
        : "";
    if (!redirectURI) {
      return { ok: false, error: "Could not complete authorization. Try signing in again." };
    }
    return { ok: true, redirectURI };
  } catch {
    return { ok: false, error: "Could not complete authorization. Try again." };
  }
}
