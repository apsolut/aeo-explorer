// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import * as schema from "@/lib/db/schema";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-admin-jobs-"));
const client = createClient({
  url: `file:${path.join(tempDir, "jobs.db").replaceAll("\\", "/")}`,
});
const testDb = drizzle({ client, schema, casing: "snake_case" });

const actor = { current: null as null | { userId: string; email: string; name: string } };

vi.mock("@/lib/db/client", () => ({ db: testDb }));
vi.mock("@/lib/auth/admin", () => ({ getAdminActor: async () => actor.current }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

const { adminRequeueAllDeadJobs, adminRequeueDeadJobs } = await import("./actions");
const { listRecentJobs } = await import("@/lib/jobs/runner");

const admin = { userId: "user_admin", email: "root@example.com", name: "Root" };

async function seedJob(id: string, status: schema.JobStatus) {
  await testDb.insert(schema.jobs).values({
    id,
    orgId: "org_x",
    type: "noop",
    status,
    attempts: 3,
    lastError: status === "dead" ? "boom" : null,
  });
}

beforeAll(async () => {
  await migrate(testDb, { migrationsFolder: "src/lib/db/migrations" });
});

afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // harmless
  }
});

beforeEach(async () => {
  actor.current = admin;
  await testDb.delete(schema.jobs);
});

describe("platform job actions", () => {
  it("refuses non-admins (server actions are directly callable)", async () => {
    actor.current = null;
    await seedJob("job_dead", "dead");
    expect(await adminRequeueDeadJobs(["job_dead"])).toEqual({
      ok: false,
      error: "Not authorized.",
    });
    expect(await adminRequeueAllDeadJobs()).toEqual({ ok: false, error: "Not authorized." });
    const [row] = await testDb.select().from(schema.jobs).where(eq(schema.jobs.id, "job_dead"));
    expect(row?.status).toBe("dead");
  });

  it("requeues a dead job and resets attempts + error", async () => {
    await seedJob("job_dead", "dead");
    const res = await adminRequeueDeadJobs(["job_dead"]);
    expect(res.ok).toBe(true);
    const [row] = await testDb.select().from(schema.jobs).where(eq(schema.jobs.id, "job_dead"));
    expect(row).toMatchObject({ status: "pending", attempts: 0, lastError: null });
  });

  it("never touches jobs that are not dead", async () => {
    await seedJob("job_done", "done");
    const res = await adminRequeueDeadJobs(["job_done"]);
    expect(res.ok).toBe(false);
    const [row] = await testDb.select().from(schema.jobs).where(eq(schema.jobs.id, "job_done"));
    expect(row?.status).toBe("done");
  });

  it("rejects an empty selection", async () => {
    expect(await adminRequeueDeadJobs([])).toEqual({ ok: false, error: "No jobs selected." });
  });

  it("retry-all requeues every dead job and leaves the rest", async () => {
    await seedJob("d1", "dead");
    await seedJob("d2", "dead");
    await seedJob("f1", "failed");
    const res = await adminRequeueAllDeadJobs();
    expect(res).toMatchObject({ ok: true, detail: "2 jobs queued to run again." });
    const rows = await testDb.select().from(schema.jobs);
    expect(Object.fromEntries(rows.map((r) => [r.id, r.status]))).toEqual({
      d1: "pending",
      d2: "pending",
      f1: "failed",
    });
  });

  it("listRecentJobs filters by status and omits payloads", async () => {
    await seedJob("d1", "dead");
    await seedJob("p1", "pending");
    const dead = await listRecentJobs({ status: "dead" });
    expect(dead.map((j) => j.id)).toEqual(["d1"]);
    expect(Object.keys(dead[0] ?? {})).not.toContain("payload");
    expect((await listRecentJobs()).length).toBe(2);
  });
});
