import { and, desc, eq, inArray } from "drizzle-orm";
import "server-only";

import { type Db, db as defaultDb } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";

export interface OauthApplicationPublic {
  clientId: string;
  name: string;
  redirectUrls: string | null;
}

export async function getOauthApplicationByClientId(
  clientId: string,
  database: Db = defaultDb,
): Promise<OauthApplicationPublic | null> {
  const [row] = await database
    .select({
      clientId: schema.oauthApplication.clientId,
      name: schema.oauthApplication.name,
      redirectUrls: schema.oauthApplication.redirectUrls,
    })
    .from(schema.oauthApplication)
    .where(eq(schema.oauthApplication.clientId, clientId))
    .limit(1);
  if (!row?.clientId) return null;
  return {
    clientId: row.clientId,
    name: row.name?.trim() || row.clientId,
    redirectUrls: row.redirectUrls ?? null,
  };
}

export interface ConnectedOauthClient {
  clientId: string;
  name: string;
  scopes: string | null;
  consentedAt: Date | null;
  tokenCount: number;
}

/** Consent + token rows for this user, joined to the application name. */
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
    .select({ clientId: schema.oauthAccessToken.clientId })
    .from(schema.oauthAccessToken)
    .where(eq(schema.oauthAccessToken.userId, userId));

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
      scopes: row.scopes ?? null,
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
        clientId: schema.oauthApplication.clientId,
        name: schema.oauthApplication.name,
      })
      .from(schema.oauthApplication)
      .where(inArray(schema.oauthApplication.clientId, ids));
    for (const app of apps) {
      if (!app.clientId) continue;
      const entry = byClient.get(app.clientId);
      if (entry && app.name) entry.name = app.name;
    }
  }

  return [...byClient.values()];
}

/**
 * Drop every MCP/OIDC grant for a user. Password reset and account scrub
 * already kill Better Auth sessions; they must also kill refresh tokens or
 * a connected agent keeps working for up to 7 days.
 */
export async function revokeUserOauthGrants(
  userId: string,
  database: Db = defaultDb,
): Promise<void> {
  await database.delete(schema.oauthAccessToken).where(eq(schema.oauthAccessToken.userId, userId));
  await database.delete(schema.oauthConsent).where(eq(schema.oauthConsent.userId, userId));
}

/** Revoke one client's tokens + consent for this user. Leaves the app row. */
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
    .delete(schema.oauthConsent)
    .where(and(eq(schema.oauthConsent.userId, userId), eq(schema.oauthConsent.clientId, clientId)));
}
