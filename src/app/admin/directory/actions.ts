"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";

import { getAdminActor } from "@/lib/auth/admin";
import { isProtectedOrg } from "@/lib/config/protected-orgs";
import { db } from "@/lib/db/client";
import * as schema from "@/lib/db/schema";
import { expediteOrgHardDelete, hardDeleteOrgCore, hardDeleteUserCore } from "@/lib/lifecycle";

/**
 * Master-admin destructive actions. Every action re-checks the ADMIN_EMAILS
 * allowlist itself — server actions are plain POST endpoints; the /admin
 * layout gate does not protect them.
 *
 * Both deletes are IMMEDIATE (no grace period): the admin surface exists for
 * spam/abuse cleanup where waiting defeats the point. The self-service flows
 * in settings keep their grace period.
 */

type ActionResult = { ok: true; detail?: string } | { ok: false; error: string };

/** Immediate hard-delete of a workspace: soft-delete marker + full cascade now. */
export async function adminDeleteWorkspace(orgId: string): Promise<ActionResult> {
  const actor = await getAdminActor();
  if (!actor) return { ok: false, error: "Not authorized." };

  const id = orgId?.trim();
  if (!id) return { ok: false, error: "Missing workspace id." };
  if (isProtectedOrg(id)) {
    return {
      ok: false,
      error: "This workspace is on DEMO_PROTECTED_ORG_IDS (showcase/operator) — refusing.",
    };
  }
  const [org] = await db
    .select({ id: schema.organization.id, slug: schema.organization.slug })
    .from(schema.organization)
    .where(eq(schema.organization.id, id))
    .limit(1);
  if (!org) return { ok: false, error: "Workspace not found." };

  try {
    // Mark eligible (past-dated soft delete + idempotent job as a safety net),
    // then run the cascade inline so the admin sees it done, not queued.
    await expediteOrgHardDelete(id, actor.userId, db);
    const outcome = await hardDeleteOrgCore(db, id);
    console.info(
      `[admin] workspace hard-delete org=${org.slug} by=${actor.email} outcome=${outcome.outcome}`,
    );
    revalidatePath("/admin/directory");
    return { ok: true, detail: `Workspace "${org.slug}" deleted.` };
  } catch (err) {
    console.error("[admin] workspace delete failed", err);
    return { ok: false, error: "Deletion failed — see server logs." };
  }
}

/**
 * Immediate user scrub: cascades any org the user solely owns, removes other
 * memberships, hard-deletes sessions/credentials, anonymizes the user row
 * (Art.17(3) husk — authored content in shared orgs stays org-owned).
 */
export async function adminDeleteUser(userId: string): Promise<ActionResult> {
  const actor = await getAdminActor();
  if (!actor) return { ok: false, error: "Not authorized." };

  const id = userId?.trim();
  if (!id) return { ok: false, error: "Missing user id." };
  if (id === actor.userId) {
    return { ok: false, error: "Refusing to delete your own admin account from here." };
  }
  const [target] = await db
    .select({ id: schema.user.id, email: schema.user.email })
    .from(schema.user)
    .where(eq(schema.user.id, id))
    .limit(1);
  if (!target) return { ok: false, error: "User not found." };

  // A user whose sole-owned org is protected would cascade the showcase — block.
  const memberships = await db
    .select({ organizationId: schema.member.organizationId, role: schema.member.role })
    .from(schema.member)
    .where(eq(schema.member.userId, id));
  const ownsProtected = memberships.some(
    (m) => m.role === "owner" && isProtectedOrg(m.organizationId),
  );
  if (ownsProtected) {
    return {
      ok: false,
      error: "User owns a protected (showcase/operator) workspace — refusing.",
    };
  }

  try {
    const result = await hardDeleteUserCore(id, db);
    console.info(
      `[admin] user scrub target=${target.email} by=${actor.email} removedMemberships=${result.removedMemberships}`,
    );
    revalidatePath("/admin/directory");
    return { ok: true, detail: `Account ${target.email} deleted and scrubbed.` };
  } catch (err) {
    console.error("[admin] user delete failed", err);
    return { ok: false, error: "Deletion failed — see server logs." };
  }
}
