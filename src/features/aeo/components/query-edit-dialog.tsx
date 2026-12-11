"use client";

import { useState } from "react";
import { toast } from "sonner";
import { updateAeoQuery } from "@/features/aeo/actions";
import { AEO_CADENCES, type AeoCadence, CADENCE_LABELS } from "@/features/aeo/lib/constants";
import { Button } from "@/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";

/**
 * Edit one tracked query: prompt, topic, and — for owner/admin — the scan
 * schedule. Shared by the monitor list and the query detail page so the two
 * can't drift.
 *
 * The cadence control is spend: scheduled runs bill unattended, so the server
 * action enforces aeo:run on it regardless of what this dialog shows.
 */
export function QueryEditDialog({
  orgSlug,
  query,
  canSchedule,
  workspaceDefaultCadence,
  open,
  onOpenChange,
  onSaved,
}: {
  orgSlug: string;
  query: { id: string; prompt: string; topic?: string | null; cadence: string };
  /** aeo:run (owner/admin): shows the schedule select. */
  canSchedule: boolean;
  /** Workspace default scan schedule (Settings → Workspace); shown as a helper note. */
  workspaceDefaultCadence?: AeoCadence;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: () => void;
}) {
  const [prompt, setPrompt] = useState(query.prompt);
  const [topic, setTopic] = useState(query.topic ?? "");
  const [cadence, setCadence] = useState<AeoCadence>(
    (AEO_CADENCES as readonly string[]).includes(query.cadence)
      ? (query.cadence as AeoCadence)
      : "manual",
  );
  const [saving, setSaving] = useState(false);

  async function save() {
    if (prompt.trim().length < 3) {
      toast.error("Prompt must be at least 3 characters.");
      return;
    }
    setSaving(true);
    try {
      await updateAeoQuery(orgSlug, {
        id: query.id,
        prompt: prompt.trim(),
        topic: topic.trim() || null,
        ...(canSchedule && cadence !== query.cadence ? { cadence } : {}),
      });
      toast.success("Query updated");
      onOpenChange(false);
      onSaved?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Update failed");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Edit query</DialogTitle>
          <DialogDescription>
            Rewording a prompt changes what the engines are asked — trends before and after are not
            the same measurement.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block text-xs font-medium">
            Prompt
            <Input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              maxLength={500}
              className="mt-1"
              data-testid="query-edit-prompt"
            />
          </label>
          <label className="block text-xs font-medium">
            Topic <span className="font-normal text-muted-foreground">(optional)</span>
            <Input
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              maxLength={200}
              className="mt-1"
              data-testid="query-edit-topic"
            />
          </label>
          {canSchedule ? (
            <>
              <label className="block text-xs font-medium">
                Scan schedule
                <select
                  value={cadence}
                  onChange={(e) => setCadence(e.target.value as AeoCadence)}
                  className="mt-1 block h-9 w-full rounded-md border bg-background px-2 text-sm"
                  data-testid="query-edit-cadence"
                >
                  {AEO_CADENCES.map((c) => (
                    <option key={c} value={c}>
                      {CADENCE_LABELS[c]}
                    </option>
                  ))}
                </select>
                {workspaceDefaultCadence ? (
                  <span
                    className="mt-1 block font-normal text-xs text-muted-foreground"
                    data-testid="query-edit-workspace-default"
                  >
                    Workspace default:{" "}
                    {CADENCE_LABELS[workspaceDefaultCadence].replace(" (recommended)", "")} —
                    changing this overrides only this query.
                  </span>
                ) : null}
                <span className="mt-1 block font-normal text-xs text-muted-foreground">
                  Scheduled scans run unattended and spend on your configured keys. Manual runs only
                  when someone presses Run.
                </span>
              </label>
              <p
                className="rounded-md border border-violet/25 bg-violet-soft/60 px-2.5 py-2 text-[13px] leading-relaxed text-foreground"
                data-testid="query-edit-cadence-tip"
              >
                <strong className="font-semibold">Tip:</strong> No need to track every day: minimum
                every 3 days, weekly is best. AI answers fluctuate from run to run, so daily runs
                spend tokens on noise, while weekly trends give a cleaner signal at a fraction of
                the cost.
              </p>
            </>
          ) : null}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving} data-testid="query-edit-save">
            {saving ? "Saving…" : "Save"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
