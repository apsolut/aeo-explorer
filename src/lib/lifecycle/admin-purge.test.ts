// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { createId } from "@paralleldrive/cuid2";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import type { LifecycleStorage } from "./org-deletion";
import {
  hardDeleteUserCore,
  isScrubbedUserEmail,
  purgeUserAccount,
  UserNotFoundError,
} from "./user-deletion";

/**
 * Platform-admin hard delete (purgeUserAccount): unlike the GDPR scrub, the
 * admin action removes the `user` row itself, cleans every user-linked row,
 * cascades sole-owned workspaces inline, and can purge husks left behind by
 * earlier scrubs.
 */

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-admin-purge-"));
const client = createClient({
  url: `file:${path.join(tempDir, "purge.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

const storageCalls: string[] = [];
const storage: LifecycleStorage = {
  deleteOrgPrefix: async (orgId: string) => {
    storageCalls.push(orgId);
    return 0;
  },
};

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // leftover temp file on Windows is harmless
  }
});

async function seedUser(label: string) {
  const id = `user_${label}_${createId()}`;
  await db.insert(schema.user).values({ id, name: label, email: `${label}-${id}@example.com` });
  return id;
}

async function seedOrg(slug: string) {
  const id = `org_${createId()}`;
  await db.insert(schema.organization).values({ id, name: slug, slug: `${slug}-${id}` });
  return id;
}

async function seedMember(orgId: string, userId: string, role: string) {
  const id = `member_${createId()}`;
  await db.insert(schema.member).values({ id, organizationId: orgId, userId, role });
  return id;
}

async function userExists(id: string) {
  return (await db.$count(schema.user, eq(schema.user.id, id))) === 1;
}

describe("platform-admin user purge", () => {
  it("removes the user row and cleans every user-linked row without FK errors", async () => {
    const target = await seedUser("purge-a");
    const other = await seedUser("purge-b");
    const shared = await seedOrg("purge-shared");
    const targetMember = await seedMember(shared, target, "member");
    await seedMember(shared, other, "owner");
    const [targetRow] = await db
      .select({ email: schema.user.email })
      .from(schema.user)
      .where(eq(schema.user.id, target));
    const email = targetRow?.email ?? "";

    await db.insert(schema.session).values({
      id: `session_${createId()}`,
      token: `token_${createId()}`,
      userId: target,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    await db.insert(schema.account).values({
      id: `account_${createId()}`,
      accountId: target,
      providerId: "credential",
      userId: target,
      password: "hash",
    });
    await db.insert(schema.invitation).values([
      {
        id: `inv_${createId()}`,
        organizationId: shared,
        email: "someone@example.com",
        inviterId: target,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
      {
        id: `inv_${createId()}`,
        organizationId: shared,
        email: email ?? "",
        inviterId: other,
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    ]);
    const appId = `oap_${createId()}`;
    await db
      .insert(schema.oauthClient)
      .values({ id: appId, clientId: appId, userId: target, redirectUris: [] });
    await db.insert(schema.oauthAccessToken).values({
      id: `oat_${createId()}`,
      token: `oat_${createId()}`,
      clientId: appId,
      userId: target,
      expiresAt: new Date(Date.now() + 3_600_000),
      createdAt: new Date(),
      scopes: ["openid"],
    });
    await db.insert(schema.oauthRefreshToken).values({
      id: `ort_${createId()}`,
      token: `ort_${createId()}`,
      clientId: appId,
      userId: target,
      expiresAt: new Date(Date.now() + 86_400_000),
      createdAt: new Date(),
      scopes: ["openid", "offline_access"],
    });
    await db.insert(schema.oauthConsent).values({
      id: `oac_${createId()}`,
      clientId: appId,
      userId: target,
      scopes: ["openid"],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.insert(schema.confirmationTokens).values({
      orgId: null,
      userId: target,
      action: "account.immediate-erase",
      params: {},
      tokenHash: createId(),
      expiresAt: new Date(Date.now() + 60_000),
    });
    await db.insert(schema.verification).values({
      id: `ver_${createId()}`,
      identifier: email ?? "",
      value: "x",
      expiresAt: new Date(Date.now() + 60_000),
    });
    await db.insert(schema.jobs).values({
      orgId: target,
      userId: target,
      type: "user.hard-delete",
      payload: {},
    });
    // Content authored in the shared workspace stays org-owned.
    await db
      .insert(schema.notes)
      .values({ orgId: shared, createdByMemberId: targetMember, title: "n", content: "c" });
    // Another account's deletion marker requested by the target.
    await db
      .update(schema.user)
      .set({ deletionRequestedBy: target })
      .where(eq(schema.user.id, other));

    const result = await purgeUserAccount(target, db, storage);

    expect(result.wasScrubbed).toBe(false);
    expect(result.removedMemberships).toBe(1);
    expect(result.deletedOrgSlugs).toEqual([]);
    expect(await userExists(target)).toBe(false);
    expect(await db.$count(schema.session, eq(schema.session.userId, target))).toBe(0);
    expect(await db.$count(schema.account, eq(schema.account.userId, target))).toBe(0);
    expect(await db.$count(schema.member, eq(schema.member.userId, target))).toBe(0);
    expect(await db.$count(schema.invitation, eq(schema.invitation.inviterId, target))).toBe(0);
    expect(await db.$count(schema.invitation, eq(schema.invitation.email, email ?? ""))).toBe(0);
    expect(
      await db.$count(schema.oauthAccessToken, eq(schema.oauthAccessToken.userId, target)),
    ).toBe(0);
    expect(await db.$count(schema.oauthConsent, eq(schema.oauthConsent.userId, target))).toBe(0);
    expect(
      await db.$count(schema.confirmationTokens, eq(schema.confirmationTokens.userId, target)),
    ).toBe(0);
    expect(
      await db.$count(schema.verification, eq(schema.verification.identifier, email ?? "")),
    ).toBe(0);
    expect(await db.$count(schema.jobs, eq(schema.jobs.userId, target))).toBe(0);
    const [app] = await db
      .select()
      .from(schema.oauthClient)
      .where(eq(schema.oauthClient.id, appId));
    expect(app?.userId).toBeNull();

    // Shared workspace, the other owner, and authored content survive.
    expect(await db.$count(schema.organization, eq(schema.organization.id, shared))).toBe(1);
    expect(await db.$count(schema.member, eq(schema.member.userId, other))).toBe(1);
    expect(await db.$count(schema.notes, eq(schema.notes.orgId, shared))).toBe(1);
    const [otherRow] = await db.select().from(schema.user).where(eq(schema.user.id, other));
    expect(otherRow?.deletionRequestedBy).toBeNull();

    // Audit trail in the shared workspace records the departure.
    const audits = await db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.orgId, shared));
    expect(
      audits.some(
        (a) =>
          a.action === "member.left" &&
          a.target === targetMember &&
          a.meta?.reason === "account-deleted-by-admin",
      ),
    ).toBe(true);
  });

  it("hard-deletes workspaces the user solely owns, inline", async () => {
    const target = await seedUser("purge-sole");
    const mate = await seedUser("purge-mate");
    const own = await seedOrg("purge-own");
    await seedMember(own, target, "owner");
    await seedMember(own, mate, "member");
    await db
      .insert(schema.notes)
      .values({ orgId: own, createdByMemberId: "x", title: "n", content: "c" });

    const result = await purgeUserAccount(target, db, storage);

    expect(result.deletedOrgSlugs).toHaveLength(1);
    expect(storageCalls).toContain(own);
    expect(await userExists(target)).toBe(false);
    expect(await db.$count(schema.organization, eq(schema.organization.id, own))).toBe(0);
    expect(await db.$count(schema.notes, eq(schema.notes.orgId, own))).toBe(0);
    expect(await db.$count(schema.member, eq(schema.member.organizationId, own))).toBe(0);
    // The co-member's account itself is untouched.
    expect(await userExists(mate)).toBe(true);
  });

  it("purges an already-anonymized deleted-*@deleted.invalid husk", async () => {
    const target = await seedUser("purge-husk");
    const owner = await seedUser("purge-husk-owner");
    const shared = await seedOrg("purge-husk-shared");
    await seedMember(shared, owner, "owner");
    await seedMember(shared, target, "member");

    // Self-service GDPR scrub leaves the husk behind…
    await hardDeleteUserCore(target, db);
    const [husk] = await db.select().from(schema.user).where(eq(schema.user.id, target));
    expect(husk?.name).toBe("Deleted user");
    expect(husk?.email).toBe(`deleted-${target}@deleted.invalid`);
    expect(isScrubbedUserEmail(husk?.email ?? "")).toBe(true);

    // …and the admin purge removes it for good.
    const result = await purgeUserAccount(target, db, storage);
    expect(result.wasScrubbed).toBe(true);
    expect(await userExists(target)).toBe(false);
    expect(await db.$count(schema.member, eq(schema.member.userId, target))).toBe(0);
  });

  it("purges a husk that still holds a retained sole-owned membership", async () => {
    const target = await seedUser("purge-husk-sole");
    const own = await seedOrg("purge-husk-own");
    await seedMember(own, target, "owner");
    // Simulate the husk state directly: anonymized row + retained membership.
    await db
      .update(schema.user)
      .set({ name: "Deleted user", email: `deleted-${target}@deleted.invalid` })
      .where(eq(schema.user.id, target));

    await purgeUserAccount(target, db, storage);
    expect(await userExists(target)).toBe(false);
    expect(await db.$count(schema.organization, eq(schema.organization.id, own))).toBe(0);
  });

  it("throws UserNotFoundError for a missing user", async () => {
    await expect(purgeUserAccount("user_missing", db, storage)).rejects.toBeInstanceOf(
      UserNotFoundError,
    );
  });

  it("the GDPR scrub still keeps the anonymized husk (self-service unchanged)", async () => {
    const target = await seedUser("purge-gdpr");
    await hardDeleteUserCore(target, db);
    const [row] = await db.select().from(schema.user).where(eq(schema.user.id, target));
    expect(row?.email).toBe(`deleted-${target}@deleted.invalid`);
  });
});
