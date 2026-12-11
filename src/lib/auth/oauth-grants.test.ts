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
    await db.insert(schema.oauthApplication).values({
      id: "app1",
      name: "Claude",
      clientId: "client-a",
      redirectUrls: "https://example.com/cb",
    });
    await db.insert(schema.oauthConsent).values([
      { id: "c1", userId: "user-a", clientId: "client-a", scopes: "openid", consentGiven: true },
      { id: "c2", userId: "user-b", clientId: "client-a", scopes: "openid", consentGiven: true },
    ]);
    await db.insert(schema.oauthAccessToken).values({
      id: "t1",
      userId: "user-a",
      clientId: "client-a",
      accessToken: "tok-a",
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
    await db.insert(schema.oauthConsent).values({
      id: "c3",
      userId: "user-c",
      clientId: "client-a",
      scopes: "openid",
      consentGiven: true,
    });
    await revokeUserOauthGrants("user-c", db);
    expect(await listUserOauthClients("user-c", db)).toHaveLength(0);
  });

  it("does not overlay names from unrelated oauth applications", async () => {
    await db.insert(schema.oauthApplication).values({
      id: "app-junk",
      name: "Junk DCR",
      clientId: "client-junk",
      redirectUrls: "https://junk.example/cb",
    });
    const listed = await listUserOauthClients("user-b", db);
    expect(listed).toHaveLength(1);
    expect(listed[0]?.clientId).toBe("client-a");
    expect(listed.every((c) => c.clientId !== "client-junk")).toBe(true);
    expect(listed[0]?.name).toBe("Claude");
  });
});
