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
 * MCP plugin tables (better-auth 1.6.x, shares the OIDC-provider schema):
 * the app acts as an OAuth provider for MCP clients (AI agents). Hand-written
 * like the rest of this file; column set verified against the plugin docs.
 * Export names must match the better-auth model names (drizzle adapter maps
 * modelName -> schema export); SQL names follow the snake_case casing.
 */
export const oauthApplication = sqliteTable("oauth_application", {
  id: text().primaryKey(),
  name: text(),
  icon: text(),
  metadata: text(),
  clientId: text().unique(),
  clientSecret: text(),
  // Plugin field is `redirectUrls`. Explicit SQL name: automatic snake_case
  // would mangle URLs → ur_ls. Consent must be live before this mapping works
  // (otherwise DCR + skip-consent becomes an OAuth grant steal).
  redirectUrls: text("redirect_urls"),
  type: text(),
  disabled: integer({ mode: "boolean" }).default(false),
  userId: text(),
  createdAt: integer({ mode: "timestamp" }),
  updatedAt: integer({ mode: "timestamp" }),
});

export const oauthAccessToken = sqliteTable(
  "oauth_access_token",
  {
    id: text().primaryKey(),
    accessToken: text().unique(),
    refreshToken: text().unique(),
    accessTokenExpiresAt: integer({ mode: "timestamp" }),
    refreshTokenExpiresAt: integer({ mode: "timestamp" }),
    clientId: text(),
    userId: text(),
    scopes: text(),
    createdAt: integer({ mode: "timestamp" }),
    updatedAt: integer({ mode: "timestamp" }),
  },
  (t) => [index("oauth_access_token_user_id_idx").on(t.userId)],
);

export const oauthConsent = sqliteTable(
  "oauth_consent",
  {
    id: text().primaryKey(),
    userId: text(),
    clientId: text(),
    scopes: text(),
    consentGiven: integer({ mode: "boolean" }),
    createdAt: integer({ mode: "timestamp" }),
    updatedAt: integer({ mode: "timestamp" }),
  },
  (t) => [index("oauth_consent_user_id_idx").on(t.userId)],
);

export type User = typeof user.$inferSelect;
export type Organization = typeof organization.$inferSelect;
export type Member = typeof member.$inferSelect;
export type Invitation = typeof invitation.$inferSelect;
