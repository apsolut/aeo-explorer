"use client";

import { useState } from "react";
import { toast } from "sonner";
import {
  AEO_CADENCES,
  type AeoCadence,
  CADENCE_LABELS,
  SCAN_CADENCE_RECOMMENDATION,
} from "@/features/aeo/lib/constants";
import { updateWorkspaceScanSchedule } from "@/features/settings/actions";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/shared/components/ui/field";

function queryCount(n: number) {
  return `${n} ${n === 1 ? "query" : "queries"}`;
}

/**
 * Settings → Workspace → Scan schedule: the workspace default for new queries,
 * with an "apply to all existing queries" option (checked by default).
 */
export function ScanScheduleForm({
  orgSlug,
  initialCadence,
  totalQueries,
  queriesOnDefault,
  disabled = false,
}: {
  orgSlug: string;
  initialCadence: AeoCadence;
  totalQueries: number;
  queriesOnDefault: number;
  /** Showcase workspace: read-only. */
  disabled?: boolean;
}) {
  const [cadence, setCadence] = useState<AeoCadence>(initialCadence);
  const [saved, setSaved] = useState<AeoCadence>(initialCadence);
  const [applyToAll, setApplyToAll] = useState(true);
  const [pending, setPending] = useState(false);
  const [summary, setSummary] = useState<string | null>(null);
  const [onDefault, setOnDefault] = useState(queriesOnDefault);
  const total = totalQueries;

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    let result: Awaited<ReturnType<typeof updateWorkspaceScanSchedule>>;
    try {
      result = await updateWorkspaceScanSchedule(orgSlug, { cadence, applyToAll });
    } catch {
      result = { ok: false as const, error: "Something went wrong" };
    }
    setPending(false);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    const label = CADENCE_LABELS[result.data.cadence];
    const message = result.data.appliedToAll
      ? `Default set to ${label} · applied to ${queryCount(result.data.updatedQueries)}`
      : `Default set to ${label} · existing queries unchanged`;
    setSaved(result.data.cadence);
    setSummary(message);
    if (result.data.appliedToAll) {
      setOnDefault(total);
    }
    toast.success(message);
  }

  return (
    <form onSubmit={onSubmit} className="max-w-md" data-testid="settings-scan-schedule-form">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="org-scan-schedule">Default scan schedule</FieldLabel>
          <select
            id="org-scan-schedule"
            name="cadence"
            value={cadence}
            onChange={(e) => setCadence(e.target.value as AeoCadence)}
            disabled={disabled || pending}
            className="h-9 rounded-md border bg-transparent px-3 text-sm"
            data-testid="settings-scan-schedule-select"
          >
            {AEO_CADENCES.map((c) => (
              <option key={c} value={c}>
                {CADENCE_LABELS[c]}
              </option>
            ))}
          </select>
          <FieldDescription>{SCAN_CADENCE_RECOMMENDATION}</FieldDescription>
          <FieldDescription>
            New queries start on this schedule. Any query can still use its own schedule from Edit
            query.
          </FieldDescription>
        </Field>
        <div className="flex items-start gap-2">
          <Checkbox
            id="org-scan-schedule-apply-all"
            checked={applyToAll}
            onCheckedChange={(v) => setApplyToAll(v === true)}
            disabled={disabled || pending}
            className="mt-0.5"
            data-testid="settings-scan-schedule-apply-all"
          />
          <label htmlFor="org-scan-schedule-apply-all" className="text-sm leading-snug">
            Apply to all existing queries in this workspace
            <span className="block text-sm text-muted-foreground">
              {total === 0
                ? "This workspace has no queries yet."
                : `${onDefault} of ${queryCount(total)} currently use ${CADENCE_LABELS[saved]}.`}
            </span>
          </label>
        </div>
        {disabled ? (
          <p className="text-sm text-muted-foreground">
            The shared showcase workspace keeps its scan schedule fixed.
          </p>
        ) : (
          <Button
            type="submit"
            disabled={pending}
            className="self-start"
            data-testid="settings-scan-schedule-save"
          >
            {pending ? "Saving…" : "Save scan schedule"}
          </Button>
        )}
        <p
          className="min-h-5 text-sm text-muted-foreground"
          aria-live="polite"
          data-testid="settings-scan-schedule-summary"
        >
          {summary}
        </p>
      </FieldGroup>
    </form>
  );
}
