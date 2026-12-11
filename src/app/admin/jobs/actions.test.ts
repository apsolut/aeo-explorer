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

const { listJobsPage, listJobTypes, jobStatusCountsFiltered } = await import("@/lib/jobs/runner");

async function seedTyped(
  id: string,
  status: schema.JobStatus,
  type: string,
  opts: { orgId?: string; lastError?: string | null; updatedAt?: Date } = {},
) {
  await testDb.insert(schema.jobs).values({
    id,
    orgId: opts.orgId ?? "org_x",
    type,
    status,
    attempts: 1,
    lastError: opts.lastError ?? null,
    payload: { secret: "tenant data" },
    updatedAt: opts.updatedAt ?? new Date(),
  });
}

describe("listJobsPage (server-side pagination + filtering)", () => {
  const base = new Date("2026-02-01T00:00:00Z").getTime();

  async function seedMany() {
    // 60 jobs: 40 scan (30 done, 10 dead), 20 email (all pending).
    for (let i = 0; i < 60; i++) {
      const scan = i < 40;
      const status: schema.JobStatus = scan ? (i < 30 ? "done" : "dead") : "pending";
      await seedTyped(
        `job_${String(i).padStart(2, "0")}`,
        status,
        scan ? "aeo.scan" : "email.send",
        {
          orgId: i === 59 ? "org_findme" : "org_x",
          lastError: status === "dead" ? "Timeout 50% while polling" : null,
          updatedAt: new Date(base + i * 1000),
        },
      );
    }
  }

  it("returns a page with total, page, pageSize and totalPages, omitting payloads", async () => {
    await seedMany();
    const p1 = await listJobsPage();
    expect(p1.items).toHaveLength(25);
    expect(p1).toMatchObject({ total: 60, page: 1, pageSize: 25, totalPages: 3 });
    expect(p1.items[0]?.id).toBe("job_59"); // most recently updated first
    expect(Object.keys(p1.items[0] ?? {})).not.toContain("payload");
    const p3 = await listJobsPage({ page: 3 });
    expect(p3.items).toHaveLength(10);
    expect(p3.page).toBe(3);
  });

  it("clamps out-of-range and invalid pages", async () => {
    await seedMany();
    expect((await listJobsPage({ page: 999 })).page).toBe(3);
    expect((await listJobsPage({ page: 0 })).page).toBe(1);
    expect((await listJobsPage({ page: -4 })).page).toBe(1);
    expect((await listJobsPage({ page: Number.NaN })).page).toBe(1);
    const empty = await listJobsPage({ status: "running", page: 5 });
    expect(empty).toMatchObject({ total: 0, page: 1, totalPages: 1 });
    expect(empty.items).toHaveLength(0);
  });

  it("supports 50 / 100 page sizes and caps oversized ones", async () => {
    await seedMany();
    expect((await listJobsPage({ pageSize: 50 })).items).toHaveLength(50);
    const big = await listJobsPage({ pageSize: 100 });
    expect(big.items).toHaveLength(60);
    expect(big.totalPages).toBe(1);
    expect((await listJobsPage({ pageSize: 5000 })).pageSize).toBe(100);
  });

  it("filters by status and by type, combined", async () => {
    await seedMany();
    expect((await listJobsPage({ status: "dead" })).total).toBe(10);
    expect((await listJobsPage({ type: "email.send" })).total).toBe(20);
    expect((await listJobsPage({ type: "aeo.scan", status: "done" })).total).toBe(30);
    expect((await listJobsPage({ type: "aeo.scan", status: "pending" })).total).toBe(0);
  });

  it("searches id, type, org/user id and last error", async () => {
    await seedMany();
    expect((await listJobsPage({ q: "job_07" })).items.map((j) => j.id)).toEqual(["job_07"]);
    expect((await listJobsPage({ q: "EMAIL." })).total).toBe(20);
    expect((await listJobsPage({ q: "findme" })).total).toBe(1);
    expect((await listJobsPage({ q: "polling" })).total).toBe(10);
  });

  it("matches LIKE wildcards literally", async () => {
    await seedMany();
    expect((await listJobsPage({ q: "50%" })).total).toBe(10);
    expect((await listJobsPage({ q: "5_%" })).total).toBe(0);
    expect((await listJobsPage({ q: "_" })).total).toBe(60); // ids contain "_"
  });

  it("pages within a filtered set and clamps to its last page", async () => {
    await seedMany();
    const r = await listJobsPage({ type: "aeo.scan", status: "done", page: 2, pageSize: 25 });
    expect(r).toMatchObject({ total: 30, page: 2, totalPages: 2 });
    expect(r.items).toHaveLength(5);
    const clamped = await listJobsPage({ type: "email.send", page: 4, pageSize: 25 });
    expect(clamped.page).toBe(1);
  });

  it("lists distinct job types and scoped status counts", async () => {
    await seedMany();
    expect(await listJobTypes()).toEqual(["aeo.scan", "email.send"]);
    expect(await jobStatusCountsFiltered()).toEqual({
      pending: 20,
      running: 0,
      done: 30,
      failed: 0,
      dead: 10,
    });
    expect(await jobStatusCountsFiltered({ type: "aeo.scan" })).toMatchObject({
      done: 30,
      dead: 10,
      pending: 0,
    });
  });
});
