"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { markAllRead, markRead } from "@/lib/notifications";
import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { orgAction } from "@/shared/lib/action";

/**
 * Every member manages their OWN notifications (the queries scope by
 * ctx.member.id), so these gate on content:read — the lowest write any member
 * holds — mirroring deleteOwnAccount.
 */

export const markNotificationRead = orgAction(
  z.object({ id: z.string().min(1) }),
  "content:read",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`notify:write:${orgId}`, { limit: 60, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded. Please wait.");
    }
    await markRead(ctx, input.id);
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/notifications`);
    } catch {} // SEC-30: best-effort reval non-fatal; control path uses ctx (Turso via lib db)
    return { id: input.id };
  },
);

export const markAllNotificationsRead = orgAction(
  z.object({}),
  "content:read",
  async (_input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`notify:write:${orgId}`, { limit: 60, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded. Please wait.");
    }
    await markAllRead(ctx);
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/notifications`);
    } catch {} // SEC-30: best-effort reval non-fatal; control path uses ctx (Turso via lib db)
    return { ok: true as const };
  },
);
