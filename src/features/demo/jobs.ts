import { and, eq, inArray, isNull, lt, notInArray } from "drizzle-orm";

import { protectedOrgIds } from "@/features/aeo/lib/demo-orgs";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { registerJobHandler } from "@/lib/jobs/handlers";
import { enqueue } from "@/lib/jobs/queue";

/**
 * Nightly demo reset.
 *
 * Public visitors get their own sandbox workspace; this wipes them daily so the
 * deployment doesn't accumulate strangers' data forever. The showcase and admin
 * workspaces are protected by the SAME allowlist that decides who may spend the
 * platform's provider keys (features/aeo/lib/demo-orgs) — deliberately one
 * source of truth, because a divergence between "who is a demo org" and "who
 * gets deleted" is how the showcase disappears.
 *
 * Safety posture, in order:
 *   1. Refuses entirely when the allowlist is empty — an unset or typo'd env var
 *      must never be read as "everything is disposable".
 *   2. Refuses when no protected org actually resolves to a row — catches a
 *      valid-looking but wrong ID.
 *   3. Only deletes orgs older than a grace window, so a visitor mid-session
 *      isn't wiped out from under themselves.
 */

declare module "@/lib/jobs/types" {
  interface JobPayloads {
    "demo.reset": {
      /** Report what would be deleted without deleting it. */
      dryRun?: boolean;
    };
  }
}

/** Sandboxes younger than this are left alone — someone may be using one. */
const GRACE_MS = 6 * 60 * 60 * 1000;

export interface DemoResetPlan {
  refused?: string;
  orgIds: string[];
  userIds: string[];
}

/**
 * Decide what a reset would remove. Pure read — separated from the delete so it
 * can be asserted on in tests and surfaced by a dry run.
 */
export async function planDemoReset(db: Db, now = new Date()): Promise<DemoResetPlan> {
  const protectedIds = Array.from(protectedOrgIds());
  if (protectedIds.length === 0) {
    return {
      refused:
        "DEMO_PROTECTED_ORG_IDS is empty — refusing to run. An unset allowlist would make every workspace, including the showcase, eligible for deletion.",
      orgIds: [],
      userIds: [],
    };
  }

  const existingProtected = await db
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .where(inArray(schema.organization.id, protectedIds));

  if (existingProtected.length === 0) {
    return {
      refused: `DEMO_PROTECTED_ORG_IDS lists ${protectedIds.length} org(s) but none exist in this database — refusing to run in case the value is wrong.`,
      orgIds: [],
      userIds: [],
    };
  }

  const cutoff = new Date(now.getTime() - GRACE_MS);
  const disposable = await db
    .select({ id: schema.organization.id })
    .from(schema.organization)
    .where(
      and(
        notInArray(schema.organization.id, protectedIds),
        lt(schema.organization.createdAt, cutoff),
        eq(schema.organization.plan, "free"),
        isNull(schema.organization.stripeCustomerId),
        isNull(schema.organization.stripeSubscriptionId),
      ),
    );

  const orgIds = disposable.map((o) => String(o.id));
  if (orgIds.length === 0) return { orgIds: [], userIds: [] };

  // Members of the doomed orgs, minus anyone who also belongs to a protected
  // one — deleting a user who is in the showcase would remove a real account.
  const doomedMembers = await db
    .select({ userId: schema.member.userId })
    .from(schema.member)
    .where(inArray(schema.member.organizationId, orgIds));

  const keepMembers = await db
    .select({ userId: schema.member.userId })
    .from(schema.member)
    .where(inArray(schema.member.organizationId, protectedIds));

  const keep = new Set(keepMembers.map((m) => String(m.userId)));
  const userIds = Array.from(
    new Set(doomedMembers.map((m) => String(m.userId)).filter((id) => !keep.has(id))),
  );

  return { orgIds, userIds };
}

/**
 * Execute a plan. Org rows cascade to the aeo_* tables (schema SEC-27), so the
 * explicit deletes here cover only what has no FK to organization.
 */
export async function applyDemoReset(db: Db, plan: DemoResetPlan): Promise<void> {
  if (plan.refused || plan.orgIds.length === 0) return;

  await db.delete(schema.member).where(inArray(schema.member.organizationId, plan.orgIds));
  await db.delete(schema.organization).where(inArray(schema.organization.id, plan.orgIds));

  if (plan.userIds.length > 0) {
    await db.delete(schema.session).where(inArray(schema.session.userId, plan.userIds));
    await db.delete(schema.account).where(inArray(schema.account.userId, plan.userIds));
    await db.delete(schema.user).where(inArray(schema.user.id, plan.userIds));
  }
}

registerJobHandler("demo.reset", async ({ db, payload }) => {
  const plan = await planDemoReset(db);
  if (plan.refused) {
    console.warn("[demo.reset] refused:", plan.refused);
    return undefined;
  }
  if (payload?.dryRun) {
    console.info(
      `[demo.reset] dry run — would remove ${plan.orgIds.length} org(s), ${plan.userIds.length} user(s)`,
    );
    return undefined;
  }
  await applyDemoReset(db, plan);
  console.info(
    `[demo.reset] removed ${plan.orgIds.length} sandbox org(s), ${plan.userIds.length} user(s)`,
  );
  return undefined;
});

/**
 * Enqueue at most one reset per UTC day. The worker cron fires every minute, so
 * the date-stamped idempotency key is what makes this daily rather than
 * per-tick.
 */
export async function enqueueDailyDemoReset(db: Db, now = new Date()): Promise<void> {
  const day = now.toISOString().slice(0, 10);
  await enqueue(
    {
      // jobs.orgId is NOT NULL and this job is platform-wide. Same convention as
      // user.hard-delete (schema/platform.ts): use a filler that cannot collide
      // with a real org id, so an org cascade never sweeps this row. Real ids
      // are cuid2, so the literal "platform" is safe.
      orgId: "platform",
      type: "demo.reset",
      payload: {},
      idempotencyKey: `demo.reset:${day}`,
    },
    db,
  );
}

export const DEMO_RESET_GRACE_MS = GRACE_MS;
