import { DownloadIcon } from "lucide-react";
import type { AnalyticsFilters } from "@/features/aeo/lib/constants";
import { Button } from "@/shared/components/ui/button";

/**
 * CSV download for the table alongside it. A plain anchor, not a fetch: the
 * route streams the file with Content-Disposition, so the browser handles the
 * save and the link stays right-clickable and shareable.
 */
export function ExportButton({
  orgSlug,
  dataset,
  filters,
  label = "Export CSV",
}: {
  orgSlug: string;
  dataset: "brands" | "sources" | "topics" | "mentions" | "answers";
  filters?: AnalyticsFilters;
  label?: string;
}) {
  const params = new URLSearchParams({ dataset });
  if (filters?.range) params.set("range", filters.range);
  if (filters?.model) params.set("model", filters.model);
  if (filters?.queryId) params.set("queryId", filters.queryId);
  if (filters?.owned) params.set("owned", filters.owned);
  // Topic + entity chips must survive into the file — the whole contract of
  // these buttons is "exports the table below with current filters applied".
  if (filters?.topic) params.set("topic", filters.topic);
  if (filters?.entity) params.set("entity", filters.entity);

  return (
    <Button asChild size="sm" variant="outline">
      <a
        href={`/api/orgs/${orgSlug}/export?${params.toString()}`}
        download
        data-testid={`export-${dataset}`}
      >
        <DownloadIcon className="size-3.5" strokeWidth={1.75} />
        {label}
      </a>
    </Button>
  );
}
