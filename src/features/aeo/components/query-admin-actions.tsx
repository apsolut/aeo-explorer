"use client";

import { Pause, Pencil, Play, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { deleteAeoQuery, updateAeoQuery } from "@/features/aeo/actions";
import { QueryEditDialog } from "@/features/aeo/components/query-edit-dialog";
import type { AeoCadence } from "@/features/aeo/lib/constants";
import { ConfirmDialog } from "@/shared/components/forms/confirm-dialog";
import { Button } from "@/shared/components/ui/button";

/**
 * Pause / edit / delete for one query, on its detail page — the same
 * housekeeping the monitor list has, so managing a query never requires
 * navigating away from its numbers. Delete routes back to the monitor:
 * staying on a page whose subject no longer exists is a 404 in waiting.
 */
export function QueryAdminActions({
  orgSlug,
  query,
  workspaceDefaultCadence,
}: {
  orgSlug: string;
  workspaceDefaultCadence?: AeoCadence;
  query: { id: string; prompt: string; topic?: string | null; cadence: string; isActive: boolean };
}) {
  const router = useRouter();
  const [editOpen, setEditOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  async function toggleActive() {
    setBusy(true);
    try {
      await updateAeoQuery(orgSlug, { id: query.id, isActive: !query.isActive });
      toast.success(query.isActive ? "Query paused" : "Query resumed");
      router.refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    setBusy(true);
    try {
      await deleteAeoQuery(orgSlug, { id: query.id });
      toast.success("Query deleted");
      router.push(`/app/${orgSlug}/monitor`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Delete failed");
      setBusy(false);
    }
  }

  return (
    <span className="flex items-center gap-1">
      <Button
        size="sm"
        variant="outline"
        onClick={toggleActive}
        disabled={busy}
        title={query.isActive ? "Pause scheduled scans" : "Resume scans"}
        data-testid="query-detail-toggle"
      >
        {query.isActive ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
        {query.isActive ? "Pause" : "Resume"}
      </Button>
      <Button
        size="sm"
        variant="outline"
        onClick={() => setEditOpen(true)}
        disabled={busy}
        title="Edit prompt, topic and schedule"
        data-testid="query-detail-edit"
      >
        <Pencil className="size-3.5" />
        Edit
      </Button>
      <ConfirmDialog
        title="Delete this monitored query?"
        description="Removes the query, its runs, and associated citations. This cannot be undone."
        confirmLabel="Delete"
        onConfirm={remove}
      >
        <Button
          size="sm"
          variant="outline"
          className="text-bad hover:text-bad"
          disabled={busy}
          title="Delete query"
          data-testid="query-detail-delete"
        >
          <Trash2 className="size-3.5" />
          Delete
        </Button>
      </ConfirmDialog>
      {editOpen ? (
        <QueryEditDialog
          orgSlug={orgSlug}
          query={query}
          canSchedule
          workspaceDefaultCadence={workspaceDefaultCadence}
          open={editOpen}
          onOpenChange={setEditOpen}
          onSaved={() => router.refresh()}
        />
      ) : null}
    </span>
  );
}
