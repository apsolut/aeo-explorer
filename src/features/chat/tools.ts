import { type ToolSet, tool } from "ai";
import { z } from "zod";
import { getNote, listNotes, searchNotes } from "@/features/example-notes/queries";
import {
  getBrandMentions,
  getModelsSummary,
  getMonitorOverview,
  listAeoCompetitors,
  listAeoQueries,
  listRecentCitations,
} from "@/features/aeo/queries";
import { hostOf } from "@/features/aeo/lib/citation-urls";
import { classifySourceHost } from "@/features/aeo/lib/source-channels";
import { isProtectedOrg } from "@/lib/config/protected-orgs";
import type { AppContext } from "@/lib/tenancy";
import { listOrgMembers } from "@/lib/tenancy";

const toIso = (unixSec: number | null | undefined): string | null =>
  unixSec ? new Date(unixSec * 1000).toISOString() : null;

/**
 * The extension point (Annex A §7 pattern): every tool is a closure over
 * AppContext calling existing ctx-scoped queries — the AI inherits ALL
 * tenancy guarantees for free. Never text-to-SQL: on a shared multi-tenant
 * database, one generated query without org_id is a tenant leak through the
 * AI front door.
 *
 * To extend for your product: add tools here (or compose registries) that
 * call YOUR feature's queries.ts. Keep outputs compact JSON — they are model
 * input and count against tokens.
 */
export function buildChatTools(ctx: AppContext): ToolSet {
  return {
    list_notes: tool({
      description: "List the workspace's notes (title, status, created date).",
      inputSchema: z.object({}),
      execute: async () => {
        const notes = await listNotes(ctx);
        return notes.slice(0, 50).map((n) => ({
          id: n.id,
          title: n.title,
          category: n.category,
          tags: n.tags,
          status: n.status,
          hasSummary: Boolean(n.summary),
          createdAt: n.createdAt.toISOString(),
        }));
      },
    }),

    search_notes: tool({
      description: "Search notes by text in title or content.",
      inputSchema: z.object({ query: z.string().min(1).max(200) }),
      execute: async ({ query }) => {
        const results = await searchNotes(ctx, query);
        return results.map((n) => ({ id: n.id, title: n.title, excerpt: n.content.slice(0, 200) }));
      },
    }),

    get_note: tool({
      description: "Read one note in full (content + AI summary if present).",
      inputSchema: z.object({ noteId: z.string().min(1) }),
      execute: async ({ noteId }) => {
        const note = await getNote(ctx, noteId);
        if (!note) return { error: "Note not found in this workspace." };
        return {
          id: note.id,
          title: note.title,
          category: note.category,
          tags: note.tags,
          content: note.content,
          summary: note.summary,
          createdAt: note.createdAt.toISOString(),
        };
      },
    }),

    workspace_info: tool({
      description:
        "Workspace facts: name/slug, member count and roles. For what the workspace tracks, use the visibility tools instead.",
      inputSchema: z.object({}),
      execute: async () => {
        const members = await listOrgMembers(ctx);
        // Showcase is a shared org of every signup — never dump the roster.
        if (isProtectedOrg(ctx.org.id)) {
          return { slug: ctx.org.slug, memberCount: members.length };
        }
        return {
          slug: ctx.org.slug,
          memberCount: members.length,
          members: members.slice(0, 15).map((m) => ({ name: m.name, role: m.role })),
        };
      },
    }),

    visibility_overview: tool({
      description:
        "The workspace's AI-visibility snapshot: tracked queries, active queries, recent runs, average visibility %, last run time. Start here for 'summarize the workspace'.",
      inputSchema: z.object({}),
      execute: async () => {
        const o = await getMonitorOverview(ctx);
        return {
          totalQueries: o.totalQueries,
          activeQueries: o.activeQueries,
          recentRuns: o.recentRuns,
          avgVisibilityPct: o.avgVisibility,
          lastRunAt: toIso(o.lastRunAt),
          recentQueries: (o.recentQueries ?? []).slice(0, 5),
        };
      },
    }),

    list_tracked_queries: tool({
      description:
        "List the prompts this workspace tracks for AI visibility (topic, active, run count, last run).",
      inputSchema: z.object({}),
      execute: async () => {
        const rows = await listAeoQueries(ctx);
        return rows.slice(0, 50).map((r) => ({
          id: r.id,
          prompt: r.prompt,
          topic: r.topic,
          active: r.isActive,
          runs: r.runs,
          lastRunAt: toIso(r.lastRunAt),
        }));
      },
    }),

    brand_mentions: tool({
      description:
        "Ranked brand vs competitor mentions in AI answers over the last N days (default 30). isOwned = the workspace's own brand.",
      inputSchema: z.object({ days: z.number().int().min(1).max(90).optional() }),
      execute: async ({ days }) => {
        const rows = await getBrandMentions(ctx, days ?? 30);
        return rows.slice(0, 15).map((m) => ({
          name: m.label,
          mentions: m.value,
          isOwned: Boolean(m.isOwned),
        }));
      },
    }),

    models_summary: tool({
      description:
        "Per-AI-model visibility: which models (ChatGPT, Claude, Gemini, …) mention the brand and how often.",
      inputSchema: z.object({}),
      execute: async () => (await getModelsSummary(ctx)).slice(0, 15),
    }),

    recent_citations: tool({
      description:
        "Most recent citations: which AI model mentioned which entity, with the answer snippet around the mention, the source URL the engine leaned on, and prompt context.",
      inputSchema: z.object({ limit: z.number().int().min(1).max(10).optional() }),
      execute: async ({ limit }) => {
        const rows = await listRecentCitations(ctx, limit ?? 5);
        return rows.map((c) => ({
          model: c.model,
          entity: c.label ?? c.entityId,
          isOwned: c.isOwned,
          // Snippets are now a window around the mention, so 400 chars carries
          // the evidence instead of the answer's opening paragraph.
          snippet: c.snippet ? c.snippet.slice(0, 400) : null,
          sourceUrl: c.citationUrl ?? null,
          sourceDomain: c.citationUrl ? hostOf(c.citationUrl) || null : null,
          sourceChannel: c.citationUrl ? classifySourceHost(hostOf(c.citationUrl)) : null,
          prompt: c.prompt ? c.prompt.slice(0, 120) : null,
          simulated: Boolean(c.simulated),
          createdAt: c.createdAt ? c.createdAt.toISOString() : null,
        }));
      },
    }),

    list_competitors: tool({
      description: "The brands this workspace tracks: its own brand (isOwned) and competitors.",
      inputSchema: z.object({}),
      execute: async () => {
        const rows = await listAeoCompetitors(ctx);
        return rows.slice(0, 25).map((c) => ({
          name: c.name,
          website: c.website,
          isOwned: c.isOwned,
        }));
      },
    }),
  };
}
