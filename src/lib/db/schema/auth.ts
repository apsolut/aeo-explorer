import { sql } from "drizzle-orm";
import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Better Auth tables (Phase 2) — core + organization plugin, per the
 * documented drizzle shape for better-auth 1.6.x. Hand-written because the
 * CLI's transitive better-sqlite3 native build fails on Windows (deviation
 * noted in PROGRESS.md); column set verified against the plugin docs.
 * Organization still carries legacy billing columns (unused; see below).
 * Better Auth supplies ids and createdAt/updatedAt values itself; SQL defaults
 * are defense in depth only.
 */

export const user = sqliteTable(
  "user",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    email: text().notNull(),
    emailVerified: integer({ mode: "boolean" }).notNull().default(false),
    image: text(),
    // Adopted from the supastarter pattern study (approved 2026-06-12):
    // cheap at Phase 2/4, painful to retrofit later.
    lastActiveOrganizationId: text(), // org switch survives logins
    onboardingComplete: integer({ mode: "boolean" }).notNull().default(false),
    locale: text(), // future i18n of emails/UI; null = default
    // Welcome tour (features/tour): set when the user finishes or skips it. Null = show it.
    tourCompletedAt: integer({ mode: "timestamp" }),
    // Phase 9b account deletion lifecycle — mirrors organization.deletedAt: a
    // soft-delete marker + who asked. While set, the account is scheduled for a
    // hard-delete scrub after the grace period; tenancy resolution surfaces it
    // as ctx.user.pendingDeletion and every app route shows the gate.
    deletionRequestedAt: integer({ mode: "timestamp" }),
    deletionRequestedBy: text(),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    updatedAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [uniqueIndex("user_email_idx").on(t.email)],
);

export const session = sqliteTable(
  "session",
  {
    id: text().primaryKey(),
    expiresAt: integer({ mode: "timestamp" }).notNull(),
    token: text().notNull(),
    ipAddress: text(),
    userAgent: text(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    activeOrganizationId: text(), // organization plugin
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    updatedAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [uniqueIndex("session_token_idx").on(t.token), index("session_user_id_idx").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text().primaryKey(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: integer({ mode: "timestamp" }),
    refreshTokenExpiresAt: integer({ mode: "timestamp" }),
    scope: text(),
    password: text(),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    updatedAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [index("account_user_id_idx").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: integer({ mode: "timestamp" }).notNull(),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
    updatedAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [index("verification_identifier_idx").on(t.identifier)],
);

export const ORG_MODES = ["personal", "team"] as const;
export type OrgMode = (typeof ORG_MODES)[number];

/**
 * How this workspace refers to its tracked brand.
 *
 * The same deployment serves two very different relationships to the data: a
 * company tracking itself, and an agency or analyst tracking someone else's
 * brand. Calling the latter "You" is simply wrong, and calling the former
 * "Main brand" is needlessly cold — so it is a per-workspace choice.
 *
 * A closed set rather than free text: the label appears in several grammatical
 * slots ("17% you" vs "Yours only" vs a badge), and each voice carries its own
 * correct wording for all of them. See features/aeo/lib/brand-voice.ts.
 */
export const BRAND_VOICES = ["main", "you", "ours"] as const;
export type BrandVoice = (typeof BRAND_VOICES)[number];

export const organization = sqliteTable(
  "organization",
  {
    id: text().primaryKey(),
    name: text().notNull(),
    slug: text().notNull(),
    logo: text(),
    metadata: text(),
    // LEGACY billing columns. Unused since the MIT open-core cleanup (no billing code reads or
    // writes them), kept so existing databases and historical migrations stay valid. Safe to
    // drop later with a new migration. (`plan`/`stripe*` are still checked by the demo-reset guard.)
    plan: text().notNull().default("free"),
    stripeCustomerId: text(),
    stripeSubscriptionId: text(),
    subscriptionStatus: text(),
    currentPeriodEnd: integer({ mode: "timestamp" }),
    mode: text().$type<OrgMode>().notNull().default("team"),
    /** How this workspace names its tracked brand — see BRAND_VOICES. */
    brandVoice: text().$type<BrandVoice>().notNull().default("main"),
    // Phase 9b deletion lifecycle: soft-delete marker + who asked. While set,
    // the org is scheduled for hard deletion after the grace period; tenancy
    // resolution surfaces it as ctx.org.pendingDeletion.
    deletedAt: integer({ mode: "timestamp" }),
    deletionRequestedBy: text(),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("organization_slug_idx").on(t.slug),
    // LEGACY unique index on the unused stripeCustomerId column; kept so existing databases and
    // historical migrations stay consistent.
    uniqueIndex("organization_stripe_customer_id_idx").on(t.stripeCustomerId),
  ],
);

export const member = sqliteTable(
  "member",
  {
    id: text().primaryKey(),
    organizationId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text().notNull().default("member"),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [
    uniqueIndex("member_org_user_idx").on(t.organizationId, t.userId),
    index("member_user_id_idx").on(t.userId),
  ],
);

export const invitation = sqliteTable(
  "invitation",
  {
    id: text().primaryKey(),
    organizationId: text()
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text().notNull(),
    role: text(),
    status: text().notNull().default("pending"),
    expiresAt: integer({ mode: "timestamp" }).notNull(),
    inviterId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer({ mode: "timestamp" }).notNull().default(sql`(unixepoch())`),
  },
  (t) => [index("invitation_org_id_idx").on(t.organizationId)],
);

/**
 * JWT plugin table (better-auth 1.7.x): signing keys for the OAuth provider's
 * ID/access tokens. The private key is stored encrypted with BETTER_AUTH_SECRET.
 */
export const jwks = sqliteTable("jwks", {
  id: text().primaryKey(),
  publicKey: text().notNull(),
  privateKey: text().notNull(),
  createdAt: integer({ mode: "timestamp" }).notNull(),
  expiresAt: integer({ mode: "timestamp" }),
  alg: text(),
  crv: text(),
});

/**
 * MCP / OAuth provider tables (better-auth 1.7.x, `@better-auth/mcp`, built on
 * `@better-auth/oauth-provider`): the app acts as an OAuth 2.1 authorization
 * server for MCP clients (AI agents). Replaces the 1.6.x OIDC-provider tables
 * (`oauth_application` + the old `oauth_access_token` / `oauth_consent` shapes).
 * Hand-written like the rest of this file; column set taken from
 * `auth generate` for 1.7.30. Export names must match the better-auth model
 * names (drizzle adapter maps modelName -> schema export). `string[]` and
 * `json` fields are stored as JSON text.
 */
export const oauthClient = sqliteTable(
  "oauth_client",
  {
    id: text().primaryKey(),
    clientId: text().notNull().unique(),
    clientSecret: text(),
    clientDiscoveryId: text(),
    disabled: integer({ mode: "boolean" }).default(false),
    skipConsent: integer({ mode: "boolean" }),
    enableEndSession: integer({ mode: "boolean" }),
    subjectType: text(),
    scopes: text({ mode: "json" }).$type<string[]>(),
    clientCredentialsScopes: text({ mode: "json" }).$type<string[]>().default([]),
    userId: text().references(() => user.id, { onDelete: "cascade" }),
    createdAt: integer({ mode: "timestamp" }),
    updatedAt: integer({ mode: "timestamp" }),
    name: text(),
    uri: text(),
    icon: text(),
    contacts: text({ mode: "json" }).$type<string[]>(),
    tos: text(),
    policy: text(),
    softwareId: text(),
    softwareVersion: text(),
    softwareStatement: text(),
    redirectUris: text({ mode: "json" }).$type<string[]>().notNull(),
    postLogoutRedirectUris: text({ mode: "json" }).$type<string[]>(),
    backchannelLogoutUri: text(),
    backchannelLogoutSessionRequired: integer({ mode: "boolean" }),
    tokenEndpointAuthMethod: text(),
    applicationType: text(),
    jwks: text(),
    jwksUri: text(),
    grantTypes: text({ mode: "json" }).$type<string[]>(),
    responseTypes: text({ mode: "json" }).$type<string[]>(),
    requirePKCE: integer("require_pkce", { mode: "boolean" }),
    dpopBoundAccessTokens: integer({ mode: "boolean" }).default(false),
    referenceId: text(),
    metadata: text({ mode: "json" }),
  },
  (t) => [index("oauth_client_user_id_idx").on(t.userId)],
);

export const oauthResource = sqliteTable("oauth_resource", {
  id: text().primaryKey(),
  identifier: text().notNull().unique(),
  name: text().notNull(),
  accessTokenTtl: integer(),
  refreshTokenTtl: integer(),
  signingAlgorithm: text(),
  signingKeyId: text(),
  allowedScopes: text({ mode: "json" }).$type<string[]>(),
  customClaims: text({ mode: "json" }),
  dpopBoundAccessTokensRequired: integer({ mode: "boolean" }).default(false),
  disabled: integer({ mode: "boolean" }).default(false),
  createdAt: integer({ mode: "timestamp" }),
  updatedAt: integer({ mode: "timestamp" }),
  policyVersion: integer().default(1),
  metadata: text({ mode: "json" }),
});

export const oauthClientResource = sqliteTable(
  "oauth_client_resource",
  {
    id: text().primaryKey(),
    clientId: text()
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    resourceId: text()
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: "cascade" }),
    metadata: text({ mode: "json" }),
    createdAt: integer({ mode: "timestamp" }),
  },
  (t) => [
    uniqueIndex("oauth_client_resource_client_resource_uidx").on(t.clientId, t.resourceId),
    index("oauth_client_resource_client_id_idx").on(t.clientId),
    index("oauth_client_resource_resource_id_idx").on(t.resourceId),
  ],
);

export const oauthRefreshToken = sqliteTable(
  "oauth_refresh_token",
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    clientId: text()
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text().references(() => session.id, { onDelete: "set null" }),
    userId: text()
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    referenceId: text(),
    authorizationCodeId: text(),
    resources: text({ mode: "json" }).$type<string[]>(),
    requestedUserInfoClaims: text({ mode: "json" }).$type<string[]>(),
    expiresAt: integer({ mode: "timestamp" }).notNull(),
    createdAt: integer({ mode: "timestamp" }).notNull(),
    revoked: integer({ mode: "timestamp" }),
    rotatedAt: integer({ mode: "timestamp" }),
    rotationReplayResponse: text(),
    rotationReplayExpiresAt: integer({ mode: "timestamp" }),
    authTime: integer({ mode: "timestamp" }),
    confirmation: text({ mode: "json" }),
    scopes: text({ mode: "json" }).$type<string[]>().notNull(),
  },
  (t) => [
    index("oauth_refresh_token_client_id_idx").on(t.clientId),
    index("oauth_refresh_token_session_id_idx").on(t.sessionId),
    index("oauth_refresh_token_user_id_idx").on(t.userId),
    index("oauth_refresh_token_authorization_code_id_idx").on(t.authorizationCodeId),
  ],
);

export const oauthAccessToken = sqliteTable(
  "oauth_access_token",
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    clientId: text()
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: text().references(() => session.id, { onDelete: "set null" }),
    userId: text().references(() => user.id, { onDelete: "cascade" }),
    referenceId: text(),
    authorizationCodeId: text(),
    resources: text({ mode: "json" }).$type<string[]>(),
    requestedUserInfoClaims: text({ mode: "json" }).$type<string[]>(),
    refreshId: text().references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
    expiresAt: integer({ mode: "timestamp" }).notNull(),
    createdAt: integer({ mode: "timestamp" }).notNull(),
    revoked: integer({ mode: "timestamp" }),
    confirmation: text({ mode: "json" }),
    scopes: text({ mode: "json" }).$type<string[]>().notNull(),
  },
  (t) => [
    index("oauth_access_token_client_id_idx").on(t.clientId),
    index("oauth_access_token_session_id_idx").on(t.sessionId),
    index("oauth_access_token_user_id_idx").on(t.userId),
    index("oauth_access_token_authorization_code_id_idx").on(t.authorizationCodeId),
    index("oauth_access_token_refresh_id_idx").on(t.refreshId),
  ],
);

export const oauthConsent = sqliteTable(
  "oauth_consent",
  {
    id: text().primaryKey(),
    clientId: text()
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    userId: text().references(() => user.id, { onDelete: "cascade" }),
    referenceId: text(),
    resources: text({ mode: "json" }).$type<string[]>(),
    requestedUserInfoClaims: text({ mode: "json" }).$type<string[]>(),
    scopes: text({ mode: "json" }).$type<string[]>().notNull(),
    createdAt: integer({ mode: "timestamp" }).notNull(),
    updatedAt: integer({ mode: "timestamp" }).notNull(),
  },
  (t) => [
    index("oauth_consent_client_id_idx").on(t.clientId),
    index("oauth_consent_user_id_idx").on(t.userId),
  ],
);

export const oauthClientAssertion = sqliteTable("oauth_client_assertion", {
  id: text().primaryKey(),
  expiresAt: integer({ mode: "timestamp" }).notNull(),
});

export type User = typeof user.$inferSelect;
export type Organization = typeof organization.$inferSelect;
export type Member = typeof member.$inferSelect;
export type Invitation = typeof invitation.$inferSelect;
