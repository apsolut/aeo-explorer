"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  createThread,
  deleteThread as deleteThreadDb,
  renameThread as renameThreadDb,
  setThreadTags as setThreadTagsDb,
} from "@/features/chat/persistence";
import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { getOrgDb } from "@/lib/tenancy";
import { orgAction } from "@/shared/lib/action";

export const newThread = orgAction(
  z.object({ title: z.string().trim().max(80).optional() }),
  "content:write",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`chat:write:${orgId}`, { limit: 20, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for chat actions. Please wait a minute.");
    }
    const id = await createThread(getOrgDb(ctx), ctx, input.title ?? "New chat");
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/chat`);
      revalidatePath(`${base}/chat/${id}`);
    } catch {} // SEC-30: best-effort revalidate; transient cache errors non-fatal (getOrgDb path used upstream; Turso remote safe)
    return { threadId: id };
  },
);

export const renameThread = orgAction(
  z.object({ threadId: z.string().min(1), title: z.string().trim().min(1).max(80) }),
  "content:write",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`chat:write:${orgId}`, { limit: 20, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for chat actions. Please wait a minute.");
    }
    await renameThreadDb(getOrgDb(ctx), ctx, input.threadId, input.title);
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/chat`);
      revalidatePath(`${base}/chat/${input.threadId}`);
    } catch {} // SEC-30: best-effort revalidate; transient cache errors non-fatal (getOrgDb path used upstream; Turso remote safe)
    return { threadId: input.threadId };
  },
);

export const setThreadTags = orgAction(
  z.object({ threadId: z.string().min(1), tags: z.array(z.string().max(64)).max(8) }), // SEC-17 per-elem max(64)
  "content:write",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`chat:write:${orgId}`, { limit: 20, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for chat actions. Please wait a minute.");
    }
    await setThreadTagsDb(getOrgDb(ctx), ctx, input.threadId, input.tags);
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/chat`);
      revalidatePath(`${base}/chat/${input.threadId}`);
    } catch {} // SEC-30: best-effort revalidate; transient cache errors non-fatal (getOrgDb path used upstream; Turso remote safe)
    return { threadId: input.threadId };
  },
);

export const deleteThread = orgAction(
  z.object({ threadId: z.string().min(1) }),
  "content:write",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`chat:write:${orgId}`, { limit: 20, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for chat actions. Please wait a minute.");
    }
    await deleteThreadDb(getOrgDb(ctx), ctx, input.threadId);
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/chat`);
      // deleted thread page will 404 gracefully on next visit
    } catch {} // SEC-30: best-effort revalidate; transient cache errors non-fatal (getOrgDb path used upstream; Turso remote safe)
    return { threadId: input.threadId };
  },
);
