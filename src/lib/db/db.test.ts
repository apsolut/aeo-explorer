// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "./schema";
import { jobs } from "./schema";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-db-test-"));
const dbFileUrl = `file:${path.join(tempDir, "test.db").replaceAll("\\", "/")}`;

const client = createClient({ url: dbFileUrl });
const db = drizzle({ client, schema, casing: "snake_case" });

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // Windows can hold the native file handle briefly past close(); a leftover
    // temp file is harmless.
  }
});

describe("db foundation (phase 1)", () => {
  it("migration creates the platform tables", async () => {
    const rows = await db.all<{ name: string }>(
      sql`SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name`,
    );
    const names = rows.map((r) => r.name);
    expect(names).toContain("jobs");
    expect(names).toContain("webhook_events");
  });

  it("inserts and reads back a job row", async () => {
    const [inserted] = await db
      .insert(jobs)
      .values({
        orgId: "org_test_1",
        type: "noop",
        payload: { hello: "world", n: 42 },
        idempotencyKey: "noop:org_test_1:2026-06-12",
      })
      .returning();

    expect(inserted).toBeDefined();
    expect(inserted?.id).toMatch(/^[a-z0-9]{20,}$/); // cuid2
    expect(inserted?.status).toBe("pending");
    expect(inserted?.attempts).toBe(0);
    expect(inserted?.maxAttempts).toBe(3);
    expect(inserted?.runAt).toBeInstanceOf(Date);

    const found = await db.select().from(jobs).where(eq(jobs.orgId, "org_test_1"));
    expect(found).toHaveLength(1);
    expect(found[0]?.payload).toEqual({ hello: "world", n: 42 });
  });

  it("enforces unique idempotency_key (and allows multiple NULLs)", async () => {
    // Drizzle wraps the driver error; the SQLITE_CONSTRAINT detail lives in
    // `cause` — the same unwrapping the golden-rule-10 typed catch relies on.
    const err = await db
      .insert(jobs)
      .values({
        orgId: "org_test_2",
        type: "noop",
        idempotencyKey: "noop:org_test_1:2026-06-12", // duplicate
      })
      .then(
        () => null,
        (e: unknown) => e,
      );
    expect(err).toBeInstanceOf(Error);
    const chain = `${String(err)} ${String((err as Error).cause ?? "")}`;
    expect(chain).toMatch(/UNIQUE|SQLITE_CONSTRAINT/i);

    // NULL keys never collide — multiple un-keyed jobs are fine.
    await db.insert(jobs).values({ orgId: "org_test_2", type: "noop" });
    await db.insert(jobs).values({ orgId: "org_test_2", type: "noop" });
    const unkeyed = await db.select().from(jobs).where(eq(jobs.orgId, "org_test_2"));
    expect(unkeyed).toHaveLength(2);
  });
});
