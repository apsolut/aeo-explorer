import { DownloadIcon } from "lucide-react";
import { Button } from "@/shared/components/ui/button";

/**
 * Direct download of the workspace archive (export.json + per-table CSVs in
 * one zip) via the synchronous archive route — no R2, no email, no job queue.
 * The old behavior queued the Phase 9b export job, which emails a signed link
 * that CANNOT send while R2 is unconfigured; never show a button that queues
 * an email that can't arrive. The job path stays dormant in lib/lifecycle for
 * post-beta scale.
 *
 * Server-renderable on purpose: the caller decides `allowed` from ctx (the
 * archive route enforces the same rule again server-side).
 */
export function ExportDataButton({ orgSlug, allowed }: { orgSlug: string; allowed: boolean }) {
  if (!allowed) {
    return (
      <p className="text-sm text-muted-foreground">
        Only workspace owners and admins can download the archive.
      </p>
    );
  }
  return (
    <Button asChild variant="outline">
      <a href={`/api/orgs/${orgSlug}/export/archive`} download data-testid="export-archive">
        <DownloadIcon data-icon="inline-start" />
        Download workspace archive
      </a>
    </Button>
  );
}
