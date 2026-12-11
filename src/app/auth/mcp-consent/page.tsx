import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/auth";
import { consentSignInRedirect } from "@/lib/auth/oauth-resume";
import { getOauthApplicationByClientId } from "@/lib/auth/oauth-grants";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { McpConsentForm } from "./consent-form";

function verificationUserId(value: string): string | null {
  try {
    const parsed = JSON.parse(value) as { userId?: unknown };
    return typeof parsed.userId === "string" && parsed.userId.length > 0 ? parsed.userId : null;
  } catch {
    return null;
  }
}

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

export default async function McpConsentPage({
  searchParams,
}: {
  searchParams?: Promise<{ consent_code?: string; client_id?: string; scope?: string }>;
}) {
  const sp = (await searchParams) ?? {};
  const consentCode = typeof sp.consent_code === "string" ? sp.consent_code : "";
  const clientId = typeof sp.client_id === "string" ? sp.client_id : "";
  const scopes = typeof sp.scope === "string" ? sp.scope.split(" ").filter(Boolean) : [];

  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) {
    redirect(
      consentSignInRedirect({ consent_code: consentCode, client_id: clientId, scope: sp.scope }),
    );
  }

  if (!consentCode && !clientId) {
    redirect("/app");
  }

  if (consentCode) {
    const [row] = await db
      .select({
        value: schema.verification.value,
        expiresAt: schema.verification.expiresAt,
      })
      .from(schema.verification)
      .where(eq(schema.verification.identifier, consentCode))
      .limit(1);
    const ownerId =
      row && (!row.expiresAt || row.expiresAt >= new Date()) ? verificationUserId(row.value) : null;
    if (!ownerId || ownerId !== session.user.id) {
      redirect("/app");
    }
  }

  const app = clientId ? await getOauthApplicationByClientId(clientId) : null;
  const clientName = app?.name || clientId || "unknown";
  const redirectHost = firstRedirectHost(app?.redirectUrls ?? null);

  return (
    <McpConsentForm
      consentCode={consentCode}
      clientId={clientId}
      clientName={clientName}
      redirectHost={redirectHost}
      scopes={scopes}
    />
  );
}
