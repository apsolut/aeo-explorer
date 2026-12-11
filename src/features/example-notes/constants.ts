import type { NoteCategory } from "@/lib/db/schema";

/**
 * UI mirror of the NOTE_CATEGORIES enum (schema is the DB/zod source of truth).
 * `value: NoteCategory` is a type-only import, so no schema/drizzle code reaches
 * the client bundle; the typechecker still rejects an invalid category value.
 */
export const NOTE_CATEGORY_OPTIONS: { value: NoteCategory; label: string }[] = [
  { value: "general", label: "General" },
  { value: "meeting", label: "Meeting" },
  { value: "idea", label: "Idea" },
  { value: "task", label: "Task" },
  { value: "reference", label: "Reference" },
];

export function categoryLabel(value: string): string {
  return NOTE_CATEGORY_OPTIONS.find((o) => o.value === value)?.label ?? value;
}

/**
 * How long a note may sit in "summarizing" before the UI stops promising a
 * summary. There is no failed status in the schema, so a permanently failed
 * job would otherwise show "queued" forever — past this window the UI says
 * the summary is unavailable instead.
 */
export const SUMMARY_PENDING_MAX_MS = 15 * 60 * 1000;

/** True when a note is still waiting on a summary that will plausibly never arrive. */
export function summaryLooksStuck(note: {
  status: string;
  summary: string | null;
  createdAt: Date | string | number;
}): boolean {
  if (note.status !== "summarizing" || note.summary) return false;
  const createdMs = new Date(note.createdAt).getTime();
  if (Number.isNaN(createdMs)) return false;
  return Date.now() - createdMs > SUMMARY_PENDING_MAX_MS;
}
