import "server-only";

import { and, desc, eq, type SQL, sql } from "drizzle-orm";
import { isProtectedOrg } from "@/lib/config/protected-orgs";
import { NOTE_CATEGORIES, type NoteCategory, notes } from "@/lib/db/schema";
import type { AppContext } from "@/lib/tenancy";
import { getOrgDb } from "@/lib/tenancy";

/** Showcase/protected orgs: notes are per-member. Team sandboxes stay shared. */
export function noteScope(ctx: AppContext): SQL {
  const org = eq(notes.orgId, ctx.org.id);
  if (isProtectedOrg(ctx.org.id)) {
    return and(org, eq(notes.createdByMemberId, ctx.member.id)) as SQL;
  }
  return org;
}

/**
 * Feature queries (golden rules 1+2): never the raw client — every exported
 * query takes ctx, gets its database via getOrgDb(ctx), AND filters by
 * ctx.org.id. The filter is defense in depth; the seam is what makes
 * per-tenant databases a config change later.
 */

export interface NotesFilter {
  category?: NoteCategory;
  /** Exact tag membership (one of the note's tags equals this). */
  tag?: string;
  /** Free-text search across title + content. */
  q?: string;
}

/** Normalize tags before persistence — trim, drop empties, dedupe, cap (mirrors chat). */
export const normalizeTags = (tags: string[]): string[] =>
  [...new Set(tags.map((t) => t.trim().slice(0, 24)).filter(Boolean))].slice(0, 8);

/**
 * List notes, org-scoped (rule 2), with optional intersecting filters. The
 * filter defaults to {} so existing callers (chat tools) keep working.
 */
export async function listNotes(ctx: AppContext, filter: NotesFilter = {}) {
  const conds: SQL[] = [noteScope(ctx)]; // org clause ALWAYS first; member on showcase
  if (filter.category) conds.push(eq(notes.category, filter.category));
  if (filter.q) {
    const term = `%${filter.q.replaceAll(/[%_]/g, "")}%`;
    conds.push(sql`(${notes.title} LIKE ${term} OR ${notes.content} LIKE ${term})`);
  }
  if (filter.tag) {
    // Exact element membership over the JSON tags array — injection-safe, org-scoped.
    conds.push(
      sql`EXISTS (SELECT 1 FROM json_each(${notes.tags}) WHERE json_each.value = ${filter.tag})`,
    );
  }
  return getOrgDb(ctx)
    .select()
    .from(notes)
    .where(and(...conds))
    .orderBy(desc(notes.createdAt));
}

/**
 * The category + tag values actually in use for this org, so the filter bar
 * only ever offers axes that exist (empty axes never render).
 */
export async function listNoteFacets(
  ctx: AppContext,
): Promise<{ categories: NoteCategory[]; tags: string[] }> {
  const rows = await getOrgDb(ctx)
    .select({ category: notes.category, tags: notes.tags })
    .from(notes)
    .where(noteScope(ctx));
  const usedCategories = new Set(rows.map((r) => r.category));
  const tagSet = new Set<string>();
  for (const row of rows) for (const tag of row.tags) tagSet.add(tag);
  return {
    categories: NOTE_CATEGORIES.filter((c) => usedCategories.has(c)),
    tags: [...tagSet].sort((a, b) => a.localeCompare(b)),
  };
}

/** Cross-org ids return null → pages map to notFound() (404, never 403). */
export async function getNote(ctx: AppContext, noteId: string) {
  const rows = await getOrgDb(ctx)
    .select()
    .from(notes)
    .where(and(eq(notes.id, noteId), noteScope(ctx)))
    .limit(1);
  return rows[0] ?? null;
}

/** LIKE search, ctx-scoped like everything else. Consumed by the chat tools. */
export async function searchNotes(ctx: AppContext, query: string) {
  const term = `%${query.replaceAll(/[%_]/g, "")}%`;
  return getOrgDb(ctx)
    .select()
    .from(notes)
    .where(and(noteScope(ctx), sql`(${notes.title} LIKE ${term} OR ${notes.content} LIKE ${term})`))
    .orderBy(desc(notes.createdAt))
    .limit(20);
}

/** Set a note's category, org-scoped (rule 10: a cross-org id matches no rows). */
export async function updateNoteCategory(
  ctx: AppContext,
  noteId: string,
  category: NoteCategory,
): Promise<void> {
  await getOrgDb(ctx)
    .update(notes)
    .set({ category, updatedAt: new Date() })
    .where(and(eq(notes.id, noteId), noteScope(ctx)));
}

/** Replace a note's tags (normalized), org-scoped. */
export async function updateNoteTags(
  ctx: AppContext,
  noteId: string,
  tags: string[],
): Promise<void> {
  await getOrgDb(ctx)
    .update(notes)
    .set({ tags: normalizeTags(tags), updatedAt: new Date() })
    .where(and(eq(notes.id, noteId), noteScope(ctx)));
}

export async function countNotes(ctx: AppContext): Promise<number> {
  const [row] = await getOrgDb(ctx)
    .select({ count: sql<number>`count(*)` })
    .from(notes)
    .where(noteScope(ctx));
  return row?.count ?? 0;
}
