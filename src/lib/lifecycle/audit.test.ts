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
import type { AppContext } from "@/lib/tenancy/context";
import { listAuditEvents, recordAudit } from "./audit";

/**
 * Phase 9b thin audit log: recordAudit writes exactly what call sites pass
 * (the invite/remove/role-change actions all funnel through it), and
 * listAuditEvents is org-scoped, actor-joined, newest-first.
 */

const tempDir = mkdtempSync(path.join(tmpdir(), "apsolut-audit-"));
const client = createClient({
  url: `file:${path.join(tempDir, "audit.db").replaceAll("\\", "/")}`,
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

async function seedOrgWithOwner(slug: string) {
  const userId = `user_${createId()}`;
  await db
    .insert(schema.user)
    .values({ id: userId, name: `Owner of ${slug}`, email: `${slug}@example.com` });
  const orgId = `org_${createId()}`;
  await db.insert(schema.organization).values({ id: orgId, name: slug, slug });
  const memberId = `member_${createId()}`;
  await db
    .insert(schema.member)
    .values({ id: memberId, organizationId: orgId, userId, role: "owner" });
  return { userId, orgId, memberId };
}

function ctxFor(orgId: string, slug: string, userId: string, memberId: string): AppContext {
  return {
    user: { id: userId, email: `${slug}@example.com`, name: slug },
    org: { id: orgId, slug, mode: "team", brandVoice: "main", pendingDeletion: null },
    member: { id: memberId, role: "owner" },
  };
}

describe("recordAudit (Phase 9b)", () => {
  it("writes a row with actor, target, and json meta intact", async () => {
    const { orgId, memberId } = await seedOrgWithOwner("audit-direct");
    // Exactly the shape the inviteMember action writes (wiring smoke).
    await recordAudit(
      {
        orgId,
        actorMemberId: memberId,
        action: "member.invited",
        target: "invitee@example.com",
        meta: { role: "admin" },
      },
      db,
    );

    const rows = await db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.orgId, orgId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.action).toBe("member.invited");
    expect(rows[0]?.actorMemberId).toBe(memberId);
    expect(rows[0]?.target).toBe("invitee@example.com");
    expect(rows[0]?.meta).toEqual({ role: "admin" });
    expect(rows[0]?.createdAt).toBeInstanceOf(Date);
  });

  it("defaults actor/target/meta to null for system events", async () => {
    const { orgId } = await seedOrgWithOwner("audit-system");
    await recordAudit({ orgId, action: "billing.payment_failed" }, db);

    const rows = await db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.orgId, orgId));
    expect(rows).toHaveLength(1);
    expect(rows[0]?.actorMemberId).toBeNull();
    expect(rows[0]?.target).toBeNull();
    expect(rows[0]?.meta).toBeNull();
  });
});

describe("listAuditEvents (settings/audit page read)", () => {
  it("is org-scoped, actor-joined, newest first, and respects the limit", async () => {
    const a = await seedOrgWithOwner("audit-list-a");
    const b = await seedOrgWithOwner("audit-list-b");

    // Explicit timestamps — unixepoch defaults have second resolution, which
    // would make same-second ordering assertions flaky.
    const base = Date.now() - 60 * 60 * 1000;
    await db.insert(schema.auditEvents).values([
      {
        orgId: a.orgId,
        actorMemberId: a.memberId,
        action: "member.invited",
        target: "x@example.com",
        createdAt: new Date(base),
      },
      {
        orgId: a.orgId,
        actorMemberId: null, // system actor (webhook)
        action: "billing.plan_changed",
        createdAt: new Date(base + 60_000),
      },
      {
        orgId: a.orgId,
        actorMemberId: "member_gone", // actor no longer resolvable
        action: "member.removed",
        createdAt: new Date(base + 120_000),
      },
      // Cross-org row that must never leak into org A's listing.
      {
        orgId: b.orgId,
        actorMemberId: b.memberId,
        action: "export.requested",
        createdAt: new Date(base + 180_000),
      },
    ]);

    const ctx = ctxFor(a.orgId, "audit-list-a", a.userId, a.memberId);
    const events = await listAuditEvents(ctx, 200, db);
    expect(events).toHaveLength(3);
    expect(events.map((e) => e.action)).toEqual([
      "member.removed",
      "billing.plan_changed",
      "member.invited",
    ]);
    // Joined actor identity; null for system and for unresolvable members.
    expect(events[2]?.actorName).toBe("Owner of audit-list-a");
    expect(events[2]?.actorEmail).toBe("audit-list-a@example.com");
    expect(events[1]?.actorName).toBeNull();
    expect(events[0]?.actorName).toBeNull();
    expect(events[0]?.actorMemberId).toBe("member_gone");

    const limited = await listAuditEvents(ctx, 2, db);
    expect(limited.map((e) => e.action)).toEqual(["member.removed", "billing.plan_changed"]);
  });
});
