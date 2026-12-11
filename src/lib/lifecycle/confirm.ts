import { and, eq } from "drizzle-orm";
import { registerConfirmAction } from "@/lib/confirm-actions/registry";
import type { Db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { expediteOrgHardDelete } from "./org-deletion";
import { hardDeleteUserCore } from "./user-deletion";

/**
 * Kit lifecycle confirmed actions (Phase 9b): the IMMEDIATE-erasure escape hatch
 * (GDPR Art.17), gated behind the single-use email-token second factor. The
 * /confirm/[token] route side-effect imports this module so the handlers are
 * registered. lib never imports features — these are kit-level actions.
 *
 * Proportional friction: the SCHEDULED, reversible deletes stay type-to-confirm
 * (the grace window is the safety net); these IRREVERSIBLE, grace-bypassing ones
 * additionally require clicking the emailed token link.
 */

declare module "@/lib/confirm-actions/types" {
  interface ConfirmActionParams {
    /** Erase the requesting user's account now (target = the token's userId). */
    "account.immediate-erase": Record<string, never>;
    "org.immediate-erase": { orgId: string };
  }
}

// ACCOUNT — a pure-DB scrub, so it runs INSIDE the consume transaction: a throw
// rolls back the single-use claim and the link stays usable. hardDeleteUserCore
// re-checks live sole-ownership itself (cascades any inherited live org), so no
// separate guard is needed here.
registerConfirmAction("account.immediate-erase", {
  describe: () => ({
    headline: "Permanently erase your account now",
    detail:
      "Your name and email will be anonymized, you'll be signed out everywhere, and you'll be removed from all workspaces. This is immediate and cannot be undone.",
  }),
  handler: async (_params, ctx) => {
    // ctx.db is the consume tx at runtime (ops roll back on throw); typed Db so
    // the scrub helper accepts it — it only uses the common select/update/delete.
    await hardDeleteUserCore(ctx.userId, ctx.db as Db);
    console.info(`[lifecycle] account immediate-erase confirmed user=${ctx.userId}`);
    return { redirectTo: "/" };
  },
});

// WORKSPACE — the cascade does network I/O (R2 purge) plus its own
// transaction, so it can't run inside the consume tx. Instead force the org past
// its grace window and expedite the hard-delete job to the next worker tick.
registerConfirmAction("org.immediate-erase", {
  describe: () => ({
    headline: "Permanently delete this workspace now",
    detail:
      "All workspace data — notes, chats, files, usage history — will be permanently erased and any active subscription cancelled. This cannot be undone.",
  }),
  handler: async (params, ctx) => {
    const database = ctx.db as Db;
    // Re-authorize against LIVE state (the handler contract): the requester must
    // STILL be an owner of this org — closes the window where the arming owner is
    // demoted/removed before opening the link. A throw rolls back the claim.
    const [membership] = await database
      .select({ role: schema.member.role })
      .from(schema.member)
      .where(
        and(eq(schema.member.organizationId, params.orgId), eq(schema.member.userId, ctx.userId)),
      )
      .limit(1);
    if (membership?.role !== "owner") {
      throw new Error("immediate-erase: requester is no longer an owner of this workspace");
    }

    await expediteOrgHardDelete(params.orgId, ctx.userId, database);
    // Durable evidence: this confirm.consumed audit row rides the very cascade it
    // triggers, so log the second-factor confirmation to stdout (it outlives the
    // org, mirroring the org.hard_deleted completion line).
    console.info(`[lifecycle] org immediate-erase confirmed org=${params.orgId} by=${ctx.userId}`);
    return { redirectTo: "/app" };
  },
});
