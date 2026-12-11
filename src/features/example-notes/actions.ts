"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { NOTE_CATEGORIES, notes } from "@/lib/db/schema";
import { enqueue } from "@/lib/jobs/queue";
import { rateLimit } from "@/lib/rate-limit/fixed-window";
import { getOrgDb } from "@/lib/tenancy";
import { orgAction } from "@/shared/lib/action";
import { noteScope, normalizeTags, updateNoteCategory, updateNoteTags } from "./queries";
import "./jobs"; // handler registration side effect

/**
 * Feature actions (golden rule 3): every server action is the orgAction
 * pipeline — zod parse → getAppContext → assertCan → handler.
 */

export const createNote = orgAction(
  z.object({
    title: z.string().trim().min(1).max(200),
    content: z.string().trim().min(1).max(20_000),
    category: z.enum(NOTE_CATEGORIES).default("general"),
    tags: z.array(z.string().max(64)).max(8).default([]), // SEC-17 per-elem max(64)
  }),
  "content:write",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`notes:write:${orgId}`, { limit: 30, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for notes. Please wait a minute.");
    }
    const [created] = await getOrgDb(ctx)
      .insert(notes)
      .values({
        orgId: ctx.org.id,
        createdByMemberId: ctx.member.id, // member, not user: history survives departure
        title: input.title,
        content: input.content,
        category: input.category,
        tags: normalizeTags(input.tags),
        status: "summarizing",
      })
      .returning({ id: notes.id });
    if (!created) throw new Error("Insert failed");
    await enqueue({
      orgId: ctx.org.id,
      type: "note.summarize",
      payload: { noteId: created.id },
      idempotencyKey: `note:summarize:${created.id}`,
    });
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/notes`);
      if (created?.id) revalidatePath(`${base}/notes/${created.id}`);
    } catch {} // SEC-30: best-effort revalidate; transient (getOrgDb for note ops, Turso remote compat)
    return { id: created.id };
  },
);

export const deleteNote = orgAction(
  z.object({ noteId: z.string().min(1) }),
  "content:write",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`notes:write:${orgId}`, { limit: 30, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for notes. Please wait a minute.");
    }
    await getOrgDb(ctx)
      .delete(notes)
      .where(and(eq(notes.id, input.noteId), noteScope(ctx)));
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/notes`);
    } catch {} // SEC-30: best-effort revalidate; transient (getOrgDb for note ops, Turso remote compat)
    return { deleted: input.noteId };
  },
);

export const setNoteCategory = orgAction(
  z.object({ noteId: z.string().min(1), category: z.enum(NOTE_CATEGORIES) }),
  "content:write",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`notes:write:${orgId}`, { limit: 30, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for notes. Please wait a minute.");
    }
    // Rule 10: a cross-org id matches no rows — a silent no-op, never a 403.
    await updateNoteCategory(ctx, input.noteId, input.category);
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/notes`);
      revalidatePath(`${base}/notes/${input.noteId}`);
    } catch {} // SEC-30: best-effort revalidate; transient (getOrgDb for note ops, Turso remote compat)
    return { noteId: input.noteId };
  },
);

export const setNoteTags = orgAction(
  z.object({ noteId: z.string().min(1), tags: z.array(z.string().max(64)).max(8) }), // SEC-17 per-elem max(64)
  "content:write",
  async (input, ctx) => {
    const orgId = ctx.org.id;
    if (!(await rateLimit(`notes:write:${orgId}`, { limit: 30, windowMs: 60_000 }))) {
      throw new Error("Rate limit exceeded for notes. Please wait a minute.");
    }
    await updateNoteTags(ctx, input.noteId, input.tags);
    try {
      const base = `/app/${ctx.org.slug}`;
      revalidatePath(`${base}/notes`);
      revalidatePath(`${base}/notes/${input.noteId}`);
    } catch {} // SEC-30: best-effort revalidate; transient (getOrgDb for note ops, Turso remote compat)
    return { noteId: input.noteId };
  },
);
