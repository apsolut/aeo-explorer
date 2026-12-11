// @vitest-environment node
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { NOTIFICATION_TYPES } from "@/lib/db/schema";
import {
  countUnread,
  listNotifications,
  markAllRead,
  markRead,
  notifyMember,
  notifyOrgOwners,
} from "@/lib/notifications";
import type { AppContext } from "@/lib/tenancy";

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-notif-"));
const client = createClient({
  url: `file:${path.join(tempDir, "notif.db").replaceAll("\\", "/")}`,
});
const db = drizzle({ client, schema, casing: "snake_case" });

const ctxA: AppContext = {
  user: { id: "user_a1", email: "a1@example.com", name: "A1" },
  org: {
    id: "org_n_a",
    slug: "n-a",
    mode: "team",
    brandVoice: "main",
    pendingDeletion: null,
  },
  member: { id: "mem_a1", role: "owner" },
};
const ctxB: AppContext = {
  user: { id: "user_b1", email: "b1@example.com", name: "B1" },
  org: {
    id: "org_n_b",
    slug: "n-b",
    mode: "team",
    brandVoice: "main",
    pendingDeletion: null,
  },
  member: { id: "mem_b1", role: "owner" },
};

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "src/lib/db/migrations" });
  await db.insert(schema.user).values([
    { id: "user_a1", name: "A1", email: "a1@example.com" },
    { id: "user_a2", name: "A2", email: "a2@example.com" },
    { id: "user_b1", name: "B1", email: "b1@example.com" },
  ]);
  await db.insert(schema.organization).values([
    { id: "org_n_a", name: "Org A", slug: "n-a" },
    { id: "org_n_b", name: "Org B", slug: "n-b" },
    { id: "org_n_none", name: "Ownerless", slug: "n-none" },
  ]);
  await db.insert(schema.member).values([
    { id: "mem_a1", organizationId: "org_n_a", userId: "user_a1", role: "owner" },
    { id: "mem_a2", organizationId: "org_n_a", userId: "user_a2", role: "member" },
    { id: "mem_b1", organizationId: "org_n_b", userId: "user_b1", role: "owner" },
  ]);
});
afterAll(() => {
  client.close();
  try {
    rmSync(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch {
    // harmless on Windows
  }
});

describe("notification emitters", () => {
  it("notifyMember inserts one row scoped to the given org + recipient", async () => {
    await notifyMember(db, "org_n_a", "mem_a1", { type: "note.summarized", title: "Summarized" });
    const rows = await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.recipientMemberId, "mem_a1"));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.orgId).toBe("org_n_a");
    expect(rows[0]?.type).toBe("note.summarized");
    expect(rows[0]?.readAt).toBeNull();
  });

  it("notifyOrgOwners notifies every OWNER (not plain members), live-resolved", async () => {
    await notifyOrgOwners(db, "org_n_a", {
      type: "billing.payment_failed",
      title: "Payment failed",
    });
    // mem_a1 is owner → gets it; mem_a2 is a plain member → does not.
    const a2 = await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.recipientMemberId, "mem_a2"));
    expect(a2).toHaveLength(0);
    const a1Owners = await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.type, "billing.payment_failed"));
    expect(a1Owners.map((r) => r.recipientMemberId)).toEqual(["mem_a1"]);
  });

  it("notifyOrgOwners on an ownerless org inserts nothing", async () => {
    await notifyOrgOwners(db, "org_n_none", { type: "billing.payment_failed", title: "x" });
    const rows = await db
      .select()
      .from(schema.notifications)
      .where(eq(schema.notifications.orgId, "org_n_none"));
    expect(rows).toHaveLength(0);
  });
});

describe("notification queries are org + member scoped", () => {
  it("countUnread counts only the caller's unread in the active org", async () => {
    // ctxA (mem_a1) currently has 2 unread (note.summarized + payment_failed).
    expect(await countUnread(ctxA, db)).toBe(2);
    // A notification for org B's owner is invisible to ctxA.
    await notifyMember(db, "org_n_b", "mem_b1", { type: "note.summarized", title: "B only" });
    expect(await countUnread(ctxA, db)).toBe(2);
    expect(await countUnread(ctxB, db)).toBe(1);
  });

  it("listNotifications returns the caller's rows newest-first", async () => {
    const rows = await listNotifications(ctxA, 20, db);
    expect(rows.length).toBe(2);
    // both belong to mem_a1 / org_n_a (scoping holds)
    expect(rows.map((r) => r.type).sort()).toEqual(["billing.payment_failed", "note.summarized"]);
  });

  it("markRead with a foreign id is a silent no-op (rule 10), and is idempotent", async () => {
    const [target] = await listNotifications(ctxA, 1, db);
    if (!target) throw new Error("seed missing");
    // ctxB cannot read ctxA's notification.
    await markRead(ctxB, target.id, db);
    expect(await countUnread(ctxA, db)).toBe(2);
    // the owner can; a second call is a no-op.
    await markRead(ctxA, target.id, db);
    await markRead(ctxA, target.id, db);
    expect(await countUnread(ctxA, db)).toBe(1);
  });

  it("markAllRead clears only the caller's remaining unread", async () => {
    await markAllRead(ctxA, db);
    expect(await countUnread(ctxA, db)).toBe(0);
    expect(await countUnread(ctxB, db)).toBe(1); // org B untouched
  });
});

describe("notification type union", () => {
  it("is the closed set the emitters use", () => {
    expect([...NOTIFICATION_TYPES].sort()).toEqual([
      "aeo.visibility_dropped",
      "billing.payment_failed",
      "member.role_changed",
      "note.summarized",
    ]);
  });
});
