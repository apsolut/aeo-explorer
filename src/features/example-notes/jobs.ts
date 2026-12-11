import { and, eq } from "drizzle-orm";
import { generateWithUsage } from "@/lib/ai";
import { PROMPTS } from "@/lib/ai/prompts";
import { effectiveModelId } from "@/lib/ai/registry";
import type { Db } from "@/lib/db/client";
import { notes } from "@/lib/db/schema";
import { registerJobHandler } from "@/lib/jobs/handlers";

/**
 * Feature job (golden rule 7: idempotent, checks state before mutating).
 * org_id is derived from the ROW, never trusted from the payload.
 * The payload map is extended via declaration merging — lib never imports us;
 * the worker route imports this module for the registration side effect.
 */
declare module "@/lib/jobs/types" {
  interface JobPayloads {
    "note.summarize": { noteId: string };
  }
}

type Generate = typeof generateWithUsage;

/** Core split out so tests inject a fake generate (no network in CI). */
export async function summarizeNoteCore(
  db: Db,
  noteId: string,
  generate: Generate = generateWithUsage,
  orgId?: string,
): Promise<"done" | "skipped"> {
  // Scope select by id + (when available) orgId from job context: prevents raw cross-org read by guessed id.
  const cond = orgId ? and(eq(notes.id, noteId), eq(notes.orgId, orgId)) : eq(notes.id, noteId);
  const [note] = await db.select().from(notes).where(cond);
  if (!note) return "skipped"; // deleted since enqueue — idempotent no-op
  if (note.summary) return "skipped"; // already summarized — idempotent no-op

  const prompt = PROMPTS.summarizeText;
  const outcome = await generate({
    orgId: note.orgId, // derived from the row
    kind: "note.summarize",
    model: "extractSmall",
    prompt: prompt.render({ content: note.content }),
    database: db,
  });

  await db
    .update(notes)
    .set({
      summary: outcome.text,
      status: "ready",
      // Rule 12: every AI output row stores model + prompt_version.
      summaryModel: effectiveModelId("extractSmall"),
      summaryPromptVersion: prompt.versionTag,
      updatedAt: new Date(),
    })
    .where(and(eq(notes.id, noteId), eq(notes.orgId, note.orgId)));

  // Notify the note's author (best-effort) — the summary is already persisted,
  // so nothing here may throw out of the job and force a spurious retry. The
  // href is the slug-LESS suffix; the renderer prepends the current slug, so no
  // org lookup is needed and a later handle rename can't break the link.
  try {
    const { notifyMember } = await import("@/lib/notifications");
    await notifyMember(db, note.orgId, note.createdByMemberId, {
      type: "note.summarized",
      title: `"${note.title}" was summarized`,
      href: `/notes/${note.id}`,
    });
  } catch (err) {
    console.error("note summary notification failed (continuing)", err);
  }

  return "done";
}

registerJobHandler("note.summarize", async ({ db, job, payload }) => {
  // Pass job.orgId (from enqueue under orgAction) for scoping the raw read inside core.
  await summarizeNoteCore(db, payload.noteId, generateWithUsage, job?.orgId);
  return undefined;
});
