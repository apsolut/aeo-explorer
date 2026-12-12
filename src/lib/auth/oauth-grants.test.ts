// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { listUserOauthClients, revokeUserClientGrant, revokeUserOauthGrants } from "./oauth-grants";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-oauth-"));
const client = createClient({
  url: `file:${path.join(tempDir, "oauth.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

function consent(id: string, userId: string, clientId: string, now: Date) {
  return {
    id,
    userId,
    clientId,
    scopes: ["openid"],
    createdAt: now,
    updatedAt: now,
  };
}

/** oauth_* rows reference user(id) since better-auth 1.7 — seed the owners. */
async function seedUsers(database: typeof db, ids: string[]) {
  for (const id of ids) {
    await database
      .insert(schema.user)
      .values({ id, name: id, email: id + "@example.com" })
      .onConflictDoNothing();
  }
}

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

describe("oauth grant revoke", () => {
  it("lists and revokes one client without touching another user", async () => {
    const now = new Date();
    await seedUsers(db, ["user-a", "user-b", "user-c"]);
    await db.insert(schema.oauthClient).values({
      id: "app1",
      name: "Claude",
      clientId: "client-a",
      redirectUris: ["https://example.com/cb"],
    });
    await db
      .insert(schema.oauthConsent)
      .values([consent("c1", "user-a", "client-a", now), consent("c2", "user-b", "client-a", now)]);
    await db.insert(schema.oauthRefreshToken).values({
      id: "t1",
      token: "tok-a",
      userId: "user-a",
      clientId: "client-a",
      expiresAt: new Date(now.getTime() + 86_400_000),
      createdAt: now,
      scopes: ["openid", "offline_access"],
    });

    const listed = await listUserOauthClients("user-a", db);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.name).toBe("Claude");
    expect(listed[0]?.tokenCount).toBe(1);

    await revokeUserClientGrant("user-a", "client-a", db);
    expect(await listUserOauthClients("user-a", db)).toHaveLength(0);
    expect(await listUserOauthClients("user-b", db)).toHaveLength(1);
  });

  it("revoke-all drops every grant for that user", async () => {
    await db.insert(schema.oauthConsent).values(consent("c3", "user-c", "client-a", new Date()));
    await revokeUserOauthGrants("user-c", db);
    expect(await listUserOauthClients("user-c", db)).toHaveLength(0);
  });

  it("does not overlay names from unrelated oauth applications", async () => {
    await db.insert(schema.oauthClient).values({
      id: "app-junk",
      name: "Junk DCR",
      clientId: "client-junk",
      redirectUris: ["https://junk.example/cb"],
    });
    const listed = await listUserOauthClients("user-b", db);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.clientId).toBe("client-a");
    expect(listed.every((c) => c.clientId !== "client-junk")).toBe(true);
    expect(listed[0]?.name).toBe("Claude");
  });
});
