import { and, eq } from "drizzle-orm";
import { env } from "@/lib/config/env";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { sendTemplateEmail } from "@/lib/email/send";
import { notifyOrgOwners } from "@/lib/notifications";

/**
 * The retention hook: after a run persists, compare the query's visibility with
 * its previous run and alert the owners when it meaningfully worsened.
 *
 * NOT a "use server" module (same posture as monitor-core, SEC-21) — callable
 * from server actions and the jobs runner, never exposed as a client action.
 */

/**
 * Trigger rule (plan Step 5): alert when the query CROSSES below 50% visibility,
 * or drops by 20+ points, versus its previous run. No previous run → never alert
 * (a first measurement is a baseline, not a change). Improvements never alert.
 */
export function shouldAlertVisibilityDrop(
  previous: number | null | undefined,
  current: number,
): boolean {
  if (previous == null) return false;
  const crossedBelowHalf = previous >= 50 && current < 50;
  const bigDrop = previous - current >= 20;
  return crossedBelowHalf || bigDrop;
}

export interface VisibilityDropArgs {
  orgId: string;
  queryId: string;
  prompt: string;
  /** The just-persisted run — used for the idempotency key and the alert link. */
  runId: string;
  currentVisibility: number;
  previousVisibility: number | null;
}

/**
 * Emit the bell notification + owner email for a qualifying drop. Idempotent per
 * run (the run id is part of the stored href; a retried job can't double-alert)
 * and fully best-effort — a failing alert must never break run persistence.
 */
export async function maybeNotifyVisibilityDrop(
  database: Db,
  args: VisibilityDropArgs,
): Promise<boolean> {
  try {
    if (!shouldAlertVisibilityDrop(args.previousVisibility, args.currentVisibility)) return false;
    const previous = args.previousVisibility as number;

    // Idempotency: one alert per run, keyed by the slug-less href we store.
    const href = `/monitor/${args.queryId}?alert=${args.runId}`;
    const [existing] = await database
      .select({ id: schema.notifications.id })
      .from(schema.notifications)
      .where(
        and(
          eq(schema.notifications.orgId, args.orgId),
          eq(schema.notifications.type, "aeo.visibility_dropped"),
          eq(schema.notifications.href, href),
        ),
      )
      .limit(1);
    if (existing) return false;

    const promptShort = args.prompt.length > 48 ? `${args.prompt.slice(0, 48)}…` : args.prompt;

    await notifyOrgOwners(database, args.orgId, {
      type: "aeo.visibility_dropped",
      title: `Visibility dropped to ${args.currentVisibility}% — "${promptShort}"`,
      body: `Down from ${previous}% on the previous check.`,
      href,
    });

    // Owner email — same single-owner lookup the payment-failed email uses.
    try {
      const [owner] = await database
        .select({
          email: schema.user.email,
          orgName: schema.organization.name,
          slug: schema.organization.slug,
        })
        .from(schema.member)
        .innerJoin(schema.user, eq(schema.member.userId, schema.user.id))
        .innerJoin(schema.organization, eq(schema.member.organizationId, schema.organization.id))
        .where(and(eq(schema.member.organizationId, args.orgId), eq(schema.member.role, "owner")))
        .limit(1);
      if (owner) {
        await sendTemplateEmail(owner.email, "visibility-dropped", {
          organizationName: owner.orgName,
          prompt: args.prompt,
          previousVisibility: previous,
          currentVisibility: args.currentVisibility,
          queryUrl: `${env.NEXT_PUBLIC_APP_URL}/app/${owner.slug}/monitor/${args.queryId}`,
        });
      }
    } catch (err) {
      console.error("[aeo] visibility-drop email failed (bell already delivered)", err);
    }

    return true;
  } catch (err) {
    console.error("[aeo] visibility-drop alert failed (continuing)", err);
    return false;
  }
}
