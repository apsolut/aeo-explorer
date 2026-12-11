// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { createId } from "@paralleldrive/cuid2";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { consumeConfirmation, hashToken } from "@/lib/confirm-actions";
import * as schema from "@/lib/db/schema";
import { registerJobHandler } from "@/lib/jobs/handlers";
import { runPendingJobs } from "@/lib/jobs/runner";
import type { AppContext } from "@/lib/tenancy/context";
import { ORG_HARD_DELETE_ORDER, orgScopedTables } from "@/lib/tenancy/org-tables";
import {
  cancelOrgDeletion,
  createOrgHardDeleteHandler,
  hardDeleteIdempotencyKey,
  hardDeleteOrgCore,
  type LifecycleStorage,
  requestOrgDeletion,
} from "./org-deletion";
import "./confirm"; // registers account.immediate-erase + org.immediate-erase
import {
  cancelUserDeletion,
  createUserHardDeleteHandler,
  deleteUserAccount,
  getUserPendingDeletion,
  hardDeleteUserCore,
  hardDeleteUserIdempotencyKey,
  requestUserDeletion,
  SoleOwnerError,
} from "./user-deletion";

/**
 * Phase 9b acceptance (blueprint): deleting a seeded org leaves ZERO DB rows
 * across every org-scoped table — enumerated from the schema barrel so a
 * future table that forgets the cascade fails here — and the entire R2 prefix
 * is purged (fake storage records the call). Plus: cancel path, sole-owner
 * refusal, and user-scrub correctness.
 */

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-lifecycle-"));
const client = createClient({
  url: `file:${path.join(tempDir, "lifecycle.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

const DAY_MS = 24 * 60 * 60 * 1000;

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

// ── Seed helpers (auth tables have no id defaults — ids are explicit) ──

async function seedUser(label: string) {
  const id = `user_${label}_${createId()}`;
  await db.insert(schema.user).values({ id, name: label, email: `${label}@example.com` });
  return id;
}

async function seedOrg(slug: string) {
  const id = `org_${createId()}`;
  await db.insert(schema.organization).values({ id, name: slug, slug });
  return id;
}

async function seedMember(orgId: string, userId: string, role: string) {
  const id = `member_${createId()}`;
  await db.insert(schema.member).values({ id, organizationId: orgId, userId, role });
  return id;
}

function ctxFor(
  orgId: string,
  slug: string,
  userId: string,
  memberId: string,
  role: "owner" | "admin" | "member" = "owner",
): AppContext {
  return {
    user: { id: userId, email: `${userId}@example.com`, name: userId },
    org: { id: orgId, slug, mode: "team", brandVoice: "main", pendingDeletion: null },
    member: { id: memberId, role },
  };
}

/** Fills every org-scoped table so the zero-rows sweep means something. */
async function seedOrgData(orgId: string, memberId: string, inviterUserId: string) {
  await db.insert(schema.notes).values([
    { orgId, createdByMemberId: memberId, title: "n1", content: "c1" },
    { orgId, createdByMemberId: memberId, title: "n2", content: "c2" },
  ]);
  const threadId = createId();
  await db.insert(schema.chatThreads).values({ id: threadId, orgId, memberId });
  await db.insert(schema.chatMessages).values([
    { orgId, threadId, role: "user", parts: [{ type: "text", text: "hi" }] },
    { orgId, threadId, role: "assistant", parts: [{ type: "text", text: "hello" }] },
  ]);
  await db.insert(schema.usageEvents).values({
    orgId,
    provider: "anthropic",
    model: "test-model",
    kind: "chat",
  });
  await db.insert(schema.externalBatches).values({
    orgId,
    provider: "anthropic",
    providerBatchId: `batch_${createId()}`,
    purpose: "extract",
  });
  await db.insert(schema.invitation).values({
    id: `inv_${createId()}`,
    organizationId: orgId,
    email: "invitee@example.com",
    expiresAt: new Date(Date.now() + DAY_MS),
    inviterId: inviterUserId,
  });
  await db.insert(schema.notifications).values({
    orgId,
    recipientMemberId: memberId,
    type: "note.summarized",
    title: "seeded",
  });
  await db.insert(schema.confirmationTokens).values({
    orgId,
    userId: inviterUserId,
    action: "test.echo",
    params: { message: "seed" },
    tokenHash: `seed_${createId()}`,
    expiresAt: new Date(Date.now() + DAY_MS),
  });
  // An unrelated org job, far in the future: the cascade must remove it while
  // still pending (blueprint: "pending jobs cancelled") — no runner ever
  // claims it in this suite.
  await db.insert(schema.jobs).values({
    orgId,
    type: "noop",
    payload: {},
    runAt: new Date(Date.now() + 365 * DAY_MS),
  });

  // Seed AEO org-scoped tables (required for full zero-sweep + orgScopedTables coverage)
  const queryId = createId();
  await db.insert(schema.aeoQueries).values({
    id: queryId,
    orgId,
    prompt: "What is AEO?",
    topic: "AEO",
    isActive: true,
  });
  const runId = createId();
  await db.insert(schema.aeoVisibilityRuns).values({
    id: runId,
    orgId,
    queryId,
    prompt: "What is AEO?",
    status: "done",
    avgVisibility: 0.42,
    completedAt: Date.now(),
  });
  await db.insert(schema.aeoLlmResponses).values({
    id: createId(),
    orgId,
    runId,
    model: "gpt-4o",
    mention: true,
    responseText: "AEO is ...",
  });
  await db.insert(schema.aeoCitations).values({
    id: createId(),
    orgId,
    runId,
    queryId,
    model: "gpt-4o",
    entityId: "acme",
    isOwned: true,
    snippet: "aeo explorer",
  });
  await db.insert(schema.aeoCompetitors).values({
    id: createId(),
    orgId,
    entityId: "globex",
    name: "Globex",
    isOwned: false,
  });
  await db.insert(schema.aeoAiConfigs).values({
    orgId,
    enabledModels: [],
    useOpenRouterAsPrimary: true,
  });
}

/**
 * Counts every org-scoped row for an org via the shared `orgScopedTables()`
 * primitive (the SAME enumeration export and the cascade-completeness guard
 * use), plus the `organization` row itself (the primitive excludes it by
 * design). A future table that forgets the cascade fails the zero-rows sweep.
 */
async function orgRowCounts(orgId: string): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const { name, table, orgColumn } of orgScopedTables()) {
    counts[name] = await db.$count(table, eq(orgColumn, orgId));
  }
  counts.organization = await db.$count(schema.organization, eq(schema.organization.id, orgId));
  return counts;
}

function fakeStorage(): { storage: LifecycleStorage; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    storage: {
      deleteOrgPrefix: async (orgId: string) => {
        calls.push(orgId);
        return 3;
      },
    },
  };
}

describe("schema-barrel enumeration", () => {
  it("sees every known org-scoped table (guards the sweep itself)", () => {
    const names = [...orgScopedTables().map((t) => t.name), "organization"].sort();
    expect(names).toEqual(
      [
        "aeo_ai_configs",
        "aeo_citations",
        "aeo_competitors",
        "aeo_llm_responses",
        "aeo_queries",
        "aeo_visibility_runs",
        "audit_events",
        "chat_messages",
        "chat_threads",
        "confirmation_tokens",
        "external_batches",
        "invitation",
        "jobs",
        "member",
        "notes",
        "notifications",
        "organization",
        "usage_events",
      ].sort(),
    );
  });

  it("ORG_HARD_DELETE_ORDER covers exactly the org-scoped tables (organization excluded)", () => {
    // Drives cascade completeness from the primitive: add a new org table
    // without listing it here (and deleting it in hardDeleteOrgCore) and this
    // fails immediately, instead of the table silently escaping erasure.
    expect([...ORG_HARD_DELETE_ORDER].sort()).toEqual(
      orgScopedTables()
        .map((t) => t.name)
        .sort(),
    );
  });
});

describe("org deletion lifecycle (Phase 9b acceptance)", () => {
  it("request → grace elapses → worker cascade leaves ZERO org rows and purges storage", async () => {
    const userA = await seedUser("alice");
    const orgA = await seedOrg("lifecycle-a");
    const memberA = await seedMember(orgA, userA, "owner");
    await seedOrgData(orgA, memberA, userA);
    // Bystanders: another org and a webhook event (no org_id — legacy
    // evidence, must survive).
    const userB = await seedUser("bystander");
    const orgB = await seedOrg("lifecycle-b");
    const memberB = await seedMember(orgB, userB, "owner");
    await db
      .insert(schema.notes)
      .values({ orgId: orgB, createdByMemberId: memberB, title: "keep", content: "me" });
    await db
      .insert(schema.webhookEvents)
      .values({ source: "legacy", externalId: `evt_${createId()}`, type: "legacy.event" });

    const ctx = ctxFor(orgA, "lifecycle-a", userA, memberA);
    const { deleteAfter } = await requestOrgDeletion(ctx, db);

    // Soft-deleted, audited, scheduled.
    const [orgRow] = await db
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.id, orgA));
    expect(orgRow?.deletedAt).toBeInstanceOf(Date);
    expect(orgRow?.deletionRequestedBy).toBe(memberA);
    expect(deleteAfter.getTime()).toBeGreaterThan(Date.now() + 29 * DAY_MS);
    const [jobRow] = await db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.idempotencyKey, hardDeleteIdempotencyKey(orgA)));
    expect(jobRow?.status).toBe("pending");
    expect(await db.$count(schema.auditEvents, eq(schema.auditEvents.orgId, orgA))).toBe(1);

    // A second request is idempotent: same clock, same single job.
    await requestOrgDeletion(ctx, db);
    expect(await db.$count(schema.jobs, eq(schema.jobs.type, "org.hard-delete"))).toBe(1);

    const { storage, calls } = fakeStorage();
    registerJobHandler("org.hard-delete", createOrgHardDeleteHandler(storage));

    // Within the grace window nothing runs (runAt is 30 days out).
    const early = await runPendingJobs({ database: db, now: new Date() });
    expect(early.claimed).toBe(0);
    expect((await orgRowCounts(orgA)).notes).toBe(2);

    // Pre-deletion: EVERY org-scoped table actually has rows, so the zero-rows
    // sweep below is non-vacuous for all of them (incl. notifications and
    // confirmation_tokens). A future org table with no seed trips this.
    const before = await orgRowCounts(orgA);
    for (const [table, count] of Object.entries(before)) {
      expect(count, `seedOrgData must populate ${table}`).toBeGreaterThan(0);
    }

    // Grace elapses — STATE-based: rewind deleted_at on the row (rule 7; the
    // handler trusts the row, not the clock the runner was given).
    const past = new Date(Date.now() - 31 * DAY_MS);
    await db
      .update(schema.organization)
      .set({ deletedAt: past })
      .where(eq(schema.organization.id, orgA));
    const stats = await runPendingJobs({
      database: db,
      now: new Date(Date.now() + 31 * DAY_MS),
    });
    expect(stats.claimed).toBe(1);
    expect(stats.done).toBe(1);

    // THE acceptance: zero rows for the org across every org-scoped table.
    const counts = await orgRowCounts(orgA);
    for (const [table, count] of Object.entries(counts)) {
      expect(count, `expected zero ${table} rows for the deleted org`).toBe(0);
    }
    // Storage prefix purged exactly once, for exactly this org.
    expect(calls).toEqual([orgA]);

    // Bystanders untouched: the other org, its note, the webhook evidence,
    // and the (scrubbable-later) user rows.
    expect(await db.$count(schema.organization, eq(schema.organization.id, orgB))).toBe(1);
    expect(await db.$count(schema.notes, eq(schema.notes.orgId, orgB))).toBe(1);
    expect(await db.$count(schema.webhookEvents)).toBeGreaterThan(0);
    expect(await db.$count(schema.user, eq(schema.user.id, userA))).toBe(1);
  });

  it("hard-delete issues a delete for EVERY org-scoped table (rows{} keys === the declared cascade)", async () => {
    const user = await seedUser("holly");
    const org = await seedOrg("lifecycle-h");
    const member = await seedMember(org, user, "owner");
    await seedOrgData(org, member, user);
    const ctx = ctxFor(org, "lifecycle-h", user, member);
    await requestOrgDeletion(ctx, db);
    // Elapse grace on the ROW (state-based; rule 7).
    await db
      .update(schema.organization)
      .set({ deletedAt: new Date(Date.now() - 31 * DAY_MS) })
      .where(eq(schema.organization.id, org));

    const { storage } = fakeStorage();
    const result = await hardDeleteOrgCore(db, org, storage, new Date());
    expect(result.outcome).toBe("deleted");
    if (result.outcome !== "deleted") return;
    // The ACTUAL tx.delete() calls (rows{} keys) must equal the declared order
    // plus organization — a forgotten delete drops a key and fails HERE. This is
    // what makes ORG_HARD_DELETE_ORDER load-bearing rather than a decorative
    // list the cascade never consults.
    expect(Object.keys(result.rows).sort()).toEqual(
      [...ORG_HARD_DELETE_ORDER, "organization"].sort(),
    );
  });

  it("fires early → grace-pending outcome reschedules instead of deleting", async () => {
    const user = await seedUser("early");
    const org = await seedOrg("lifecycle-early");
    const member = await seedMember(org, user, "owner");
    const ctx = ctxFor(org, "lifecycle-early", user, member);
    await requestOrgDeletion(ctx, db);

    const { storage, calls } = fakeStorage();
    const result = await hardDeleteOrgCore(db, org, storage, new Date());
    expect(result.outcome).toBe("grace-pending");
    expect(calls).toEqual([]);
    expect(await db.$count(schema.organization, eq(schema.organization.id, org))).toBe(1);
    await cancelOrgDeletion(ctx, db); // leave no scheduled job behind
  });

  it("cancel during grace keeps everything and frees the idempotency key for a re-request", async () => {
    const user = await seedUser("carol");
    const org = await seedOrg("lifecycle-c");
    const member = await seedMember(org, user, "owner");
    await seedOrgData(org, member, user);
    const ctx = ctxFor(org, "lifecycle-c", user, member);

    await requestOrgDeletion(ctx, db);
    await cancelOrgDeletion(ctx, db);

    const [orgRow] = await db
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.id, org));
    expect(orgRow?.deletedAt).toBeNull();
    expect(orgRow?.deletionRequestedBy).toBeNull();
    // The scheduled job is dead and its unique key is freed.
    const orgJobs = await db.select().from(schema.jobs).where(eq(schema.jobs.orgId, org));
    const cancelled = orgJobs.find((j) => j.type === "org.hard-delete");
    expect(cancelled?.status).toBe("dead");
    expect(cancelled?.idempotencyKey).toBeNull();

    // Even a worker run far past the original grace window deletes nothing.
    const { storage, calls } = fakeStorage();
    registerJobHandler("org.hard-delete", createOrgHardDeleteHandler(storage));
    await runPendingJobs({ database: db, now: new Date(Date.now() + 31 * DAY_MS) });
    const counts = await orgRowCounts(org);
    expect(counts.notes).toBe(2);
    expect(counts.organization).toBe(1);
    expect(calls).toEqual([]);

    // Cancelled-then-claimed race: the handler re-checks the ROW and no-ops.
    const raced = await hardDeleteOrgCore(db, org, storage);
    expect(raced).toEqual({ outcome: "skipped", reason: "deletion-cancelled" });

    // Re-request enqueues a FRESH job (the dead one no longer blocks the key).
    await requestOrgDeletion(ctx, db);
    const [fresh] = await db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.idempotencyKey, hardDeleteIdempotencyKey(org)));
    expect(fresh?.status).toBe("pending");
    await cancelOrgDeletion(ctx, db); // clean up the schedule
  });
});

describe("user account deletion (Phase 9b)", () => {
  it("refuses while the user solely owns a live org, listing the slugs", async () => {
    const user = await seedUser("dora");
    const org = await seedOrg("lifecycle-d");
    await seedMember(org, user, "owner");
    await db.insert(schema.session).values({
      id: `session_${createId()}`,
      token: `token_${createId()}`,
      userId: user,
      expiresAt: new Date(Date.now() + DAY_MS),
    });

    await expect(deleteUserAccount(user, db)).rejects.toThrow(SoleOwnerError);
    await expect(deleteUserAccount(user, db)).rejects.toMatchObject({
      slugs: ["lifecycle-d"],
    });
    // Refusal mutates NOTHING: name, email, sessions, membership intact.
    const [row] = await db.select().from(schema.user).where(eq(schema.user.id, user));
    expect(row?.name).toBe("dora");
    expect(row?.email).toBe("dora@example.com");
    expect(await db.$count(schema.session, eq(schema.session.userId, user))).toBe(1);
    expect(await db.$count(schema.member, eq(schema.member.userId, user))).toBe(1);
  });

  it("scrubs personal fields, revokes sessions, and resolves memberships", async () => {
    const leaver = await seedUser("erin");
    const stayer = await seedUser("frank");
    const org = await seedOrg("lifecycle-e");
    const leaverMember = await seedMember(org, leaver, "owner");
    await seedMember(org, stayer, "owner"); // second owner → not sole-owned
    await db
      .update(schema.user)
      .set({ image: "https://example.com/a.png", lastActiveOrganizationId: org })
      .where(eq(schema.user.id, leaver));
    await db.insert(schema.session).values({
      id: `session_${createId()}`,
      token: `token_${createId()}`,
      userId: leaver,
      expiresAt: new Date(Date.now() + DAY_MS),
    });
    await db.insert(schema.account).values({
      id: `account_${createId()}`,
      accountId: leaver,
      providerId: "credential",
      userId: leaver,
      password: "hash",
    });

    const result = await deleteUserAccount(leaver, db);
    expect(result.removedMemberships).toBe(1);
    expect(result.retainedMembershipSlugs).toEqual([]);

    const [row] = await db.select().from(schema.user).where(eq(schema.user.id, leaver));
    expect(row?.name).toBe("Deleted user");
    expect(row?.email).toBe(`deleted-${leaver}@deleted.invalid`);
    expect(row?.image).toBeNull();
    expect(row?.emailVerified).toBe(false);
    expect(row?.lastActiveOrganizationId).toBeNull();
    expect(await db.$count(schema.session, eq(schema.session.userId, leaver))).toBe(0);
    expect(await db.$count(schema.account, eq(schema.account.userId, leaver))).toBe(0);
    expect(await db.$count(schema.member, eq(schema.member.userId, leaver))).toBe(0);
    // Departure audited in the org; the org and the other owner are intact.
    const audits = await db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.orgId, org));
    expect(audits.some((a) => a.action === "member.left" && a.target === leaverMember)).toBe(true);
    expect(await db.$count(schema.member, eq(schema.member.userId, stayer))).toBe(1);
    expect(await db.$count(schema.organization, eq(schema.organization.id, org))).toBe(1);
  });

  it("sole-owned but already soft-deleted orgs do not block; membership rides the cascade", async () => {
    const user = await seedUser("gina");
    const org = await seedOrg("lifecycle-g");
    const member = await seedMember(org, user, "owner");
    const ctx = ctxFor(org, "lifecycle-g", user, member);
    await requestOrgDeletion(ctx, db);

    const result = await deleteUserAccount(user, db);
    expect(result.retainedMembershipSlugs).toEqual(["lifecycle-g"]);
    // Membership intentionally kept — the org's hard-delete removes it.
    expect(await db.$count(schema.member, eq(schema.member.userId, user))).toBe(1);
    const [row] = await db.select().from(schema.user).where(eq(schema.user.id, user));
    expect(row?.name).toBe("Deleted user");
  });
});

describe("scheduled account deletion (grace window, reversible)", () => {
  it("request sets the marker + schedules the scrub; cancel reverts and frees the key", async () => {
    const user = await seedUser("ivan"); // no orgs → no sole-owner block
    const { deleteAfter } = await requestUserDeletion(
      { userId: user, email: "ivan@example.com" },
      db,
    );
    expect(deleteAfter.getTime()).toBeGreaterThan(Date.now() + 29 * DAY_MS);
    expect(await getUserPendingDeletion(user, db)).toBeInstanceOf(Date);

    const [job] = await db
      .select()
      .from(schema.jobs)
      .where(eq(schema.jobs.idempotencyKey, hardDeleteUserIdempotencyKey(user)));
    expect(job?.status).toBe("pending");
    expect(job?.userId).toBe(user);
    expect(job?.orgId).toBe(user); // NOT-NULL org_id filler

    // A second request is idempotent: same clock, same single job.
    await requestUserDeletion({ userId: user, email: "ivan@example.com" }, db);
    expect(await db.$count(schema.jobs, eq(schema.jobs.userId, user))).toBe(1);

    await cancelUserDeletion(user, db);
    expect(await getUserPendingDeletion(user, db)).toBeNull();
    const [dead] = await db.select().from(schema.jobs).where(eq(schema.jobs.userId, user));
    expect(dead?.status).toBe("dead");
    expect(dead?.idempotencyKey).toBeNull();
  });

  it("refuses to schedule while the user solely owns a LIVE org", async () => {
    const user = await seedUser("liam");
    const org = await seedOrg("lifecycle-l");
    await seedMember(org, user, "owner");
    await expect(
      requestUserDeletion({ userId: user, email: "liam@example.com" }, db),
    ).rejects.toThrow(SoleOwnerError);
    expect(await getUserPendingDeletion(user, db)).toBeNull(); // nothing scheduled
  });

  it("scrub CASCADES a live sole-owned org rather than orphaning it as a husk owner", async () => {
    // A co-owner can leave during the grace window, leaving the deleting user the
    // sole owner of a LIVE org by scrub time — the scrub must not anonymize them
    // while leaving a reachable workspace owned only by the husk.
    const user = await seedUser("mila");
    const org = await seedOrg("lifecycle-m");
    await seedMember(org, user, "owner");

    await hardDeleteUserCore(user, db); // the no-throw core the job + immediate path use
    const [orgRow] = await db
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.id, org));
    expect(orgRow?.deletedAt).toBeInstanceOf(Date); // forced into its cascade
    const [job] = await db
      .select()
      .from(schema.jobs)
      .where(and(eq(schema.jobs.orgId, org), eq(schema.jobs.type, "org.hard-delete")));
    expect(job?.status).toBe("pending");

    // Running that cascade removes the retained husk membership — no orphan.
    const { storage } = fakeStorage();
    await hardDeleteOrgCore(db, org, storage, new Date());
    expect(await db.$count(schema.member, eq(schema.member.userId, user))).toBe(0);
    expect(await db.$count(schema.organization, eq(schema.organization.id, org))).toBe(0);
  });

  it("cancel after the scrub job is CLAIMED (running) still frees the key for a re-request", async () => {
    const user = await seedUser("nico");
    await requestUserDeletion({ userId: user, email: "nico@example.com" }, db);
    // Simulate a runner having claimed the job (status='running').
    await db
      .update(schema.jobs)
      .set({ status: "running" })
      .where(eq(schema.jobs.idempotencyKey, hardDeleteUserIdempotencyKey(user)));

    await cancelUserDeletion(user, db);
    const [cancelled] = await db.select().from(schema.jobs).where(eq(schema.jobs.userId, user));
    expect(cancelled?.idempotencyKey).toBeNull(); // freed despite 'running'

    // A fresh request can now actually schedule (not silently dedupe to nothing).
    await requestUserDeletion({ userId: user, email: "nico@example.com" }, db);
    const pending = await db
      .select()
      .from(schema.jobs)
      .where(
        and(
          eq(schema.jobs.idempotencyKey, hardDeleteUserIdempotencyKey(user)),
          eq(schema.jobs.status, "pending"),
        ),
      );
    expect(pending).toHaveLength(1);
  });

  it("the scheduled scrub no-ops if early or cancelled, and scrubs exactly once when due", async () => {
    const user = await seedUser("juno");
    await db.insert(schema.session).values({
      id: `session_${createId()}`,
      token: `token_${createId()}`,
      userId: user,
      expiresAt: new Date(Date.now() + DAY_MS),
    });
    await requestUserDeletion({ userId: user, email: "juno@example.com" }, db);
    const handler = createUserHardDeleteHandler();
    const job = (
      await db
        .select()
        .from(schema.jobs)
        .where(eq(schema.jobs.idempotencyKey, hardDeleteUserIdempotencyKey(user)))
    )[0];
    if (!job) throw new Error("expected a scheduled user.hard-delete job");

    // Early fire → reschedule, no scrub.
    const early = await handler({ db, job, payload: {} });
    expect(early).toMatchObject({ reschedule: expect.anything() });
    expect((await db.select().from(schema.user).where(eq(schema.user.id, user)))[0]?.name).toBe(
      "juno",
    );

    // Cancelled → no-op even if the job somehow fires.
    await cancelUserDeletion(user, db);
    expect(await handler({ db, job, payload: {} })).toBeUndefined();
    expect((await db.select().from(schema.user).where(eq(schema.user.id, user)))[0]?.name).toBe(
      "juno",
    );

    // Re-request + elapse grace on the ROW → scrub.
    await requestUserDeletion({ userId: user, email: "juno@example.com" }, db);
    await db
      .update(schema.user)
      .set({ deletionRequestedAt: new Date(Date.now() - 31 * DAY_MS) })
      .where(eq(schema.user.id, user));
    const dueJob = (
      await db
        .select()
        .from(schema.jobs)
        .where(and(eq(schema.jobs.userId, user), eq(schema.jobs.status, "pending")))
    )[0];
    if (!dueJob) throw new Error("expected a pending user.hard-delete job");
    expect(await handler({ db, job: dueJob, payload: {} })).toBeUndefined();
    const [row] = await db.select().from(schema.user).where(eq(schema.user.id, user));
    expect(row?.name).toBe("Deleted user");
    expect(row?.email).toBe(`deleted-${user}@deleted.invalid`);
    expect(await db.$count(schema.session, eq(schema.session.userId, user))).toBe(0);
  });

  it("a user.hard-delete job is never swept by a sibling org's hard-delete (org_id filler)", async () => {
    const user = await seedUser("kim");
    await requestUserDeletion({ userId: user, email: "kim@example.com" }, db);
    expect(await db.$count(schema.jobs, eq(schema.jobs.userId, user))).toBe(1);

    // Hard-delete an unrelated org: its cascade deletes jobs WHERE org_id = that
    // org. The user job's org_id is the userId (user_…), which never collides.
    const owner = await seedUser("kim-owner");
    const org = await seedOrg("lifecycle-k");
    const ownerMember = await seedMember(org, owner, "owner");
    const ctx = ctxFor(org, "lifecycle-k", owner, ownerMember);
    await requestOrgDeletion(ctx, db);
    await db
      .update(schema.organization)
      .set({ deletedAt: new Date(Date.now() - 31 * DAY_MS) })
      .where(eq(schema.organization.id, org));
    const { storage } = fakeStorage();
    const result = await hardDeleteOrgCore(db, org, storage, new Date());
    expect(result.outcome).toBe("deleted");

    expect(await db.$count(schema.jobs, eq(schema.jobs.userId, user))).toBe(1); // survived
  });
});

describe("immediate erasure (Art.17, email-token gated)", () => {
  it("account.immediate-erase scrubs the user inside the consume tx (bypasses grace)", async () => {
    const user = await seedUser("nora");
    await db.insert(schema.session).values({
      id: `session_${createId()}`,
      token: `token_${createId()}`,
      userId: user,
      expiresAt: new Date(Date.now() + DAY_MS),
    });
    const raw = "erase-acct-1";
    await db.insert(schema.confirmationTokens).values({
      orgId: null,
      userId: user,
      action: "account.immediate-erase",
      params: {},
      tokenHash: hashToken(raw),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const result = await consumeConfirmation(raw, user, db);
    expect(result).toEqual({ outcome: "executed", redirectTo: "/" });
    const [row] = await db.select().from(schema.user).where(eq(schema.user.id, user));
    expect(row?.name).toBe("Deleted user");
    expect(await db.$count(schema.session, eq(schema.session.userId, user))).toBe(0);
  });

  it("org.immediate-erase expedites the hard-delete past the grace window", async () => {
    const owner = await seedUser("opal");
    const org = await seedOrg("lifecycle-o");
    await seedMember(org, owner, "owner");
    const raw = "erase-org-1";
    await db.insert(schema.confirmationTokens).values({
      orgId: org,
      userId: owner,
      action: "org.immediate-erase",
      params: { orgId: org },
      tokenHash: hashToken(raw),
      expiresAt: new Date(Date.now() + 60_000),
    });

    const result = await consumeConfirmation(raw, owner, db);
    expect(result).toEqual({ outcome: "executed", redirectTo: "/app" });

    // Org stamped past its grace window + a hard-delete job ready to run now.
    const [orgRow] = await db
      .select()
      .from(schema.organization)
      .where(eq(schema.organization.id, org));
    expect(orgRow?.deletedAt?.getTime()).toBeLessThan(Date.now());
    const [job] = await db
      .select()
      .from(schema.jobs)
      .where(and(eq(schema.jobs.orgId, org), eq(schema.jobs.type, "org.hard-delete")));
    expect(job?.status).toBe("pending");
    expect(job?.runAt.getTime()).toBeLessThanOrEqual(Date.now());

    // Running it now cascades (the grace check passes immediately).
    const { storage } = fakeStorage();
    const outcome = await hardDeleteOrgCore(db, org, storage, new Date());
    expect(outcome.outcome).toBe("deleted");
    expect(await db.$count(schema.organization, eq(schema.organization.id, org))).toBe(0);
  });
});
