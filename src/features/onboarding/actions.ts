"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { addAeoCompetitor, addAeoQuery, listAeoQueriesAction } from "@/features/aeo/actions";
import { inviteMember, updateOrganization } from "@/features/settings/actions";
import { auth } from "@/lib/auth/auth";
import { markOnboardingComplete } from "@/lib/auth/onboarding-gate";
import { resolveAppContextForUser } from "@/lib/tenancy/context";

const completeOnboardingSchema = z.object({
  name: z.string().trim().min(1).max(100),
  orgSlug: z.string().min(1),
  orgName: z.string().trim().min(1).max(100),
  newSlug: z.string().trim().optional(),
  teamMode: z.boolean(),
  invites: z
    .array(z.object({ email: z.email(), role: z.enum(["member", "admin"]) }))
    .max(10)
    .optional(),
  // Brand step: powers first value — the owned brand entity (share-of-voice needs to
  // know who "you" are) plus three starter prompts on the workspace default scan schedule (weekly unless changed).
  brandName: z.string().trim().max(120).optional(),
  brandCategory: z.string().trim().max(120).optional(),
  brandWebsite: z.string().trim().max(2048).optional(),
});

export type CompleteOnboardingInput = z.input<typeof completeOnboardingSchema>;

/**
 * The single onboarding finalizer. A PLAIN action (not orgAction): the mutation
 * is self-scoped to the session user + their own active org. It still asserts
 * ownership before the org write (cross-org guard), then reuses the settings
 * actions verbatim for the rename + invites.
 */
export async function completeOnboarding(input: CompleteOnboardingInput) {
  const parsed = completeOnboardingSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: "Invalid input" };
  const data = parsed.data;

  const requestHeaders = await headers();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) return { ok: false as const, error: "Not signed in." };

  // Membership guard (was owner-only): any member of the orgSlug may complete
  // onboarding for it. This supports the end-to-end invite journey for new users
  // who sign up via /auth/accept-invite, get added as non-owner (member/admin),
  // land on /app (gate), then /onboarding for the *invited* org. Owners/admins of
  // the target get full workspace rename + teamMode + onboard-invites; plain
  // members get profile update + mark complete (edits from wizard step are no-op
  // server-side, which is correct — use Settings → general after).
  const resolution = await resolveAppContextForUser(
    { id: session.user.id, email: session.user.email, name: session.user.name },
    data.orgSlug,
  );
  if (!resolution.ok) {
    return {
      ok: false as const,
      error: "You can only complete onboarding for a workspace you belong to.",
    };
  }
  const orgId = resolution.ctx.org.id;
  const role = resolution.ctx.member.role;
  const canManage = role === "owner" || role === "admin";

  // 1. display name (input:true — the client API can set it). Always allowed.
  await auth.api.updateUser({ body: { name: data.name }, headers: requestHeaders });

  // 2. rename the workspace — reuses the settings action. ONLY for owners/admins
  //    (org:update gate inside). Plain members (post-accept) get a no-op; slug/name
  //    from invite owner is authoritative. Prevents permission error in invite flow.
  let finalSlug = data.orgSlug;
  if (canManage) {
    const wantsSlugChange = Boolean(data.newSlug && data.newSlug !== data.orgSlug);
    const renamed = await updateOrganization(data.orgSlug, {
      name: data.orgName,
      ...(wantsSlugChange ? { slug: data.newSlug } : {}),
    });
    if (!renamed.ok) return renamed;
    finalSlug = renamed.data.slug;
  }

  // 3. flip the input:false flags FIRST — completion must NOT depend on the
  //    best-effort invites below (a failing invite can never strand the user).
  //    Only flip org to teamMode when the completing user canManage.
  await markOnboardingComplete(session.user.id, { teamMode: canManage && data.teamMode, orgId });

  // 4. optional invites — genuinely best-effort. Only owners/admins during their
  //    initial workspace creation; invitees use Settings → Members later.
  if (canManage) {
    const seen = new Set<string>();
    for (const invite of data.invites ?? []) {
      const key = invite.email.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      try {
        await inviteMember(finalSlug, invite);
      } catch (err) {
        console.error("onboarding invite failed (continuing)", invite.email, err);
      }
    }
  }

  // 5. Brand + starter prompts — best-effort like invites (never strands the user).
  //    Creates the OWNED brand entity (share-of-voice can't identify "you" without it)
  //    and seeds three buyer-style prompts on the workspace default scan schedule (weekly by default), so a fresh workspace
  //    reaches its first real visibility data in one click from the dashboard.
  const brand = data.brandName?.trim();
  if (canManage && brand) {
    try {
      await addAeoCompetitor(finalSlug, {
        entityId: brand, // action's zod transform slugifies this into the stable id
        name: brand,
        website: data.brandWebsite?.trim() || undefined,
        isOwned: true,
      });
    } catch (err) {
      // Duplicate (re-run) or transient failure — the user can mark a brand later.
      console.error("onboarding brand create failed (continuing)", err);
    }

    try {
      // Idempotence: only seed when the workspace has no queries yet (a re-submitted
      // wizard must not duplicate prompts).
      const existing = await listAeoQueriesAction(finalSlug, {});
      const hasQueries = existing.ok && Array.isArray(existing.data) && existing.data.length > 0;
      if (!hasQueries) {
        const category = data.brandCategory?.trim();
        const prompts = category
          ? [
              `What is the best ${category}?`,
              `Which ${category} would you recommend for a mid-size company?`,
              `What are the best alternatives to ${brand}?`,
            ]
          : [
              `What are the best alternatives to ${brand}?`,
              `Is ${brand} a good choice?`,
              `What do people say about ${brand}?`,
            ];
        for (const prompt of prompts) {
          try {
            await addAeoQuery(finalSlug, {
              prompt,
              topic: category || null,
            });
          } catch (err) {
            console.error("onboarding query seed failed (continuing)", prompt, err);
          }
        }
      }
    } catch (err) {
      console.error("onboarding query seeding skipped (continuing)", err);
    }
  }

  return { ok: true as const, slug: finalSlug };
}
