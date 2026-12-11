import { NotesPanel } from "@/features/example-notes/components/notes-panel";
import {
  countNotes,
  listNoteFacets,
  listNotes,
  type NotesFilter,
} from "@/features/example-notes/queries";
import { NOTE_CATEGORIES, type NoteCategory } from "@/lib/db/schema";
import { getAppContext } from "@/lib/tenancy";
import { ErrorBoundary, PageHeader } from "@/shared/components";

/** Next delivers `string | string[]` per key (repeated query keys → array). */
function firstParam(value?: string | string[]): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export default async function NotesPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{
    category?: string | string[];
    tag?: string | string[];
    q?: string | string[];
  }>;
}) {
  const { orgSlug } = await params;
  const sp = await searchParams;
  const ctx = await getAppContext(orgSlug);

  // Invalid/malformed params are silently dropped (no 400) — the list just stays unfiltered.
  const rawCategory = firstParam(sp.category);
  const category = NOTE_CATEGORIES.includes(rawCategory as NoteCategory)
    ? (rawCategory as NoteCategory)
    : undefined;
  const filter: NotesFilter = {
    category,
    tag: firstParam(sp.tag)?.trim() || undefined,
    q: firstParam(sp.q)?.trim() || undefined,
  };

  const [notes, facets, totalCount] = await Promise.all([
    listNotes(ctx, filter).catch(() => [] as Awaited<ReturnType<typeof listNotes>>),
    listNoteFacets(ctx).catch(
      () => ({ categories: [], tags: [] }) as Awaited<ReturnType<typeof listNoteFacets>>,
    ),
    countNotes(ctx).catch(() => 0), // unfiltered total — drives "showing N of M"
  ]);
  const aiEnabled = true;

  return (
    <div className="flex w-full max-w-6xl flex-col gap-6">
      <PageHeader
        title="Notes"
        description={`Shared workspace notes with AI summaries. ${totalCount} saved so far.`}
      />
      <ErrorBoundary>
        <NotesPanel
          notes={notes}
          facets={facets}
          filter={filter}
          totalCount={totalCount}
          aiEnabled={aiEnabled}
        />
      </ErrorBoundary>
    </div>
  );
}
