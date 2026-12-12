// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { listUserOauthClients, loadUserOauthClients } from "./oauth-grants";

/**
 * Regression: /app/[org]/settings/agents crashed with "Minified React error
 * #441" (a Server Components render error, message hidden in production) when
 * the OAuth grant tables were missing or in the pre-0027 shape. The loader must
 * turn that into a result the page can render, not an exception.
 */
const tempDir = mkdtempSync(path.join(tmpdir(), "aeo-oauth-grants-"));
const clients: ReturnType<typeof createClient>[] = [];

function openDb(name: string) {
  const client = createClient({
    url: `file:${path.join(tempDir, name).replaceAll("\\", "/")}`,
  });
  clients.push(client);
  return drizzle({ client, schema, casing: "snake_case" }) as unknown as Db;
}

afterEach(() => vi.restoreAllMocks());
afterAll(() => {
  for (const c of clients) c.close();
  rmSync(tempDir, { recursive: true, force: true });
});

describe("loadUserOauthClients", () => {
  it("does not throw when the OAuth tables do not exist (unmigrated database)", async () => {
    const empty = openDb("unmigrated.db");
    // The raw loader really does throw here; that is what crashed the page.
    await expect(listUserOauthClients("user-1", empty)).rejects.toThrow();

    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(loadUserOauthClients("user-1", empty)).resolves.toEqual({ ok: false });
    expect(spy).toHaveBeenCalled();
  });

  it("returns an empty list on a fully migrated database", async () => {
    const migrated = openDb("migrated.db");
    await migrate(migrated as never, { migrationsFolder: "src/lib/db/migrations" });
    await expect(loadUserOauthClients("user-1", migrated)).resolves.toEqual({
      ok: true,
      clients: [],
    });
  });
});
