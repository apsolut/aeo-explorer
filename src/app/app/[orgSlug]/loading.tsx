import { CardGridSkeleton, DetailSkeleton, Spinner } from "@/shared/components";

/**
 * Workspace loading boundary at the [orgSlug] level: neutral skeleton blocks
 * (header, KPI row, chart + list) that fit any /app/* page — no page-specific
 * headings or copy, since this renders on every route in the workspace.
 */
export default function OrgWorkspaceLoading() {
  return (
    <div className="max-w-6xl space-y-8" aria-busy="true">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <Spinner className="size-4" /> Loading…
      </div>

      <div className="space-y-1">
        <div className="h-7 w-56 rounded bg-muted" />
        <div className="h-4 w-80 rounded bg-muted/60" />
      </div>

      <CardGridSkeleton cards={4} />

      <div className="grid gap-4 xl:grid-cols-3">
        <div className="min-h-[180px] rounded-lg border bg-card p-4 xl:col-span-2">
          <DetailSkeleton />
        </div>
        <div className="min-h-[180px] rounded-lg border bg-card p-4">
          <div className="mb-3 h-3 w-24 rounded bg-muted" />
          <div className="space-y-2">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={`skel-bar-${i}`} className="h-4 rounded bg-muted" aria-hidden="true" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
