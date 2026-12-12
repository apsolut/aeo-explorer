import { and, desc, eq, inArray } from "drizzle-orm";
import "server-only";

import { type Db, db as defaultDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

export interface OauthApplicationPublic {
  clientId: string;
  name: string;
  redirectUrls: string | null;
}

/** JSON string[] columns come back parsed; tolerate legacy comma/space strings. */
function toStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((v): v is string => typeof v === "string");
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (Array.isArray(parsed)) return parsed.filter((v): v is string => typeof v === "string");
    } catch {
      // not JSON
    }
    return value.split(/[\s,]+/).filter(Boolean);
  }
  return [];
}

export async function getOauthApplicationByClientId(
  clientId: string,
  database: Db = defaultDb,
): Promise<OauthApplicationPublic | null> {
  const [row] = await database
    .select({
      clientId: schema.oauthClient.clientId,
      name: schema.oauthClient.name,
      redirectUris: schema.oauthClient.redirectUris,
    })
    .from(schema.oauthClient)
    .where(eq(schema.oauthClient.clientId, clientId))
    .limit(1);
  if (!row?.clientId) return null;
  const uris = toStringList(row.redirectUris);
  return {
    clientId: row.clientId,
    name: row.name?.trim() || row.clientId,
    redirectUrls: uris.length > 0 ? uris.join(",") : null,
  };
}

export interface ConnectedOauthClient {
  clientId: string;
  name: string;
  scopes: string | null;
  consentedAt: Date | null;
  tokenCount: number;
}

function scopesLabel(value: unknown): string | null {
  const list = toStringList(value);
  return list.length > 0 ? list.join(" ") : null;
}

/** Consent + refresh-token rows for this user, joined to the client name. */
export async function listUserOauthClients(
  userId: string,
  database: Db = defaultDb,
): Promise<ConnectedOauthClient[]> {
  const consents = await database
    .select({
      clientId: schema.oauthConsent.clientId,
      scopes: schema.oauthConsent.scopes,
      createdAt: schema.oauthConsent.createdAt,
    })
    .from(schema.oauthConsent)
    .where(eq(schema.oauthConsent.userId, userId))
    .orderBy(desc(schema.oauthConsent.createdAt));

  const tokens = await database
    .select({ clientId: schema.oauthRefreshToken.clientId })
    .from(schema.oauthRefreshToken)
    .where(eq(schema.oauthRefreshToken.userId, userId));

  const tokenCount = new Map<string, number>();
  for (const row of tokens) {
    const id = row.clientId;
    if (!id) continue;
    tokenCount.set(id, (tokenCount.get(id) ?? 0) + 1);
  }

  const byClient = new Map<string, ConnectedOauthClient>();
  for (const row of consents) {
    if (!row.clientId) continue;
    byClient.set(row.clientId, {
      clientId: row.clientId,
      name: row.clientId,
      scopes: scopesLabel(row.scopes),
      consentedAt: row.createdAt ?? null,
      tokenCount: tokenCount.get(row.clientId) ?? 0,
    });
  }
  for (const [clientId, count] of tokenCount) {
    if (byClient.has(clientId)) continue;
    byClient.set(clientId, {
      clientId,
      name: clientId,
      scopes: null,
      consentedAt: null,
      tokenCount: count,
    });
  }

  const ids = [...byClient.keys()];
  if (ids.length > 0) {
    const apps = await database
      .select({
        clientId: schema.oauthClient.clientId,
        name: schema.oauthClient.name,
      })
      .from(schema.oauthClient)
      .where(inArray(schema.oauthClient.clientId, ids));
    for (const app of apps) {
      if (!app.clientId) continue;
      const entry = byClient.get(app.clientId);
      if (entry && app.name) entry.name = app.name;
    }
  }

  return [...byClient.values()];
}

/**
 * Page-safe variant of listUserOauthClients for Server Components.
 *
 * The OAuth grant tables were replaced in migration 0027. On a database that
 * has not been migrated yet (or any transient DB failure) the queries throw,
 * and an uncaught throw inside a Server Component reaches the browser as the
 * opaque production error "Minified React error #441" with only a digest.
 * Returning a result lets the page render a clear notice instead of crashing,
 * and the real error is still logged on the server.
 */
export async function loadUserOauthClients(
  userId: string,
  database: Db = defaultDb,
): Promise<{ ok: true; clients: ConnectedOauthClient[] } | { ok: false }> {
  try {
    return { ok: true, clients: await listUserOauthClients(userId, database) };
  } catch (error) {
    console.error("[settings/agents] could not list connected OAuth clients:", error);
    return { ok: false };
  }
}

/**
 * Drop every MCP/OAuth grant for a user. Password reset and account scrub
 * already kill Better Auth sessions; they must also kill refresh tokens and
 * consents or a connected agent can mint new access tokens. Already-issued
 * JWT access tokens are verified statelessly and expire on their own (1 hour
 * by default).
 */
export async function revokeUserOauthGrants(
  userId: string,
  database: Db = defaultDb,
): Promise<void> {
  await database.delete(schema.oauthAccessToken).where(eq(schema.oauthAccessToken.userId, userId));
  await database
    .delete(schema.oauthRefreshToken)
    .where(eq(schema.oauthRefreshToken.userId, userId));
  await database.delete(schema.oauthConsent).where(eq(schema.oauthConsent.userId, userId));
}

/** Revoke one client's tokens + consent for this user. Leaves the client row. */
export async function revokeUserClientGrant(
  userId: string,
  clientId: string,
  database: Db = defaultDb,
): Promise<void> {
  await database
    .delete(schema.oauthAccessToken)
    .where(
      and(
        eq(schema.oauthAccessToken.userId, userId),
        eq(schema.oauthAccessToken.clientId, clientId),
      ),
    );
  await database
    .delete(schema.oauthRefreshToken)
    .where(
      and(
        eq(schema.oauthRefreshToken.userId, userId),
        eq(schema.oauthRefreshToken.clientId, clientId),
      ),
    );
  await database
    .delete(schema.oauthConsent)
    .where(and(eq(schema.oauthConsent.userId, userId), eq(schema.oauthConsent.clientId, clientId)));
}
