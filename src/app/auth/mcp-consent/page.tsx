import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";

import { auth } from "@/lib/auth/auth";
import { consentSignInRedirect } from "@/lib/auth/oauth-resume";
import { getOauthApplicationByClientId } from "@/lib/auth/oauth-grants";
import { env } from "@/lib/config/env";
import { McpConsentForm } from "./consent-form";

function firstRedirectHost(redirectUrls: string | null): string | null {
  if (!redirectUrls) return null;
  const first = redirectUrls.split(",")[0]?.trim();
  if (!first) return null;
  try {
    return new URL(first).host;
  } catch {
    return null;
  }
}

type RawSearch = Record<string, string | string[] | undefined>;

function toParams(sp: RawSearch): URLSearchParams {
  const params = new URLSearchParams();
  for (const [key, raw] of Object.entries(sp)) {
    if (Array.isArray(raw)) {
      for (const v of raw) params.append(key, v);
    } else if (typeof raw === "string") {
      params.set(key, raw);
    }
  }
  return params;
}

/**
 * MCP consent screen (better-auth 1.7 OAuth provider). The provider redirects
 * here with the authorization query plus an HMAC signature (`sig`, `exp`).
 * The consent decision posts that exact query back as `oauth_query`, which the
 * provider verifies again before issuing the code.
 */
export default async function McpConsentPage({
  searchParams,
}: {
  searchParams?: Promise<RawSearch>;
}) {
  const sp = (await searchParams) ?? {};
  const params = toParams(sp);
  const clientId = params.get("client_id") ?? "";
  const scopes = (params.get("scope") ?? "").split(" ").filter(Boolean);

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect(consentSignInRedirect(params));
  }

  if (!clientId || !params.get("sig")) {
    redirect("/app");
  }

  // Reject tampered or expired authorization requests before showing Allow.
  const secret = env.BETTER_AUTH_SECRET ?? "";
  const valid = secret ? await verifyOAuthQueryParams(params.toString(), secret) : false;
  if (!valid) {
    redirect("/app");
  }

  const app = await getOauthApplicationByClientId(clientId);
  const clientName = app?.name || clientId || "unknown";
  const redirectHost = firstRedirectHost(app?.redirectUrls ?? null);

  return (
    <McpConsentForm
      clientId={clientId}
      clientName={clientName}
      redirectHost={redirectHost}
      scopes={scopes}
    />
  );
}
