"use client";

import { ArrowLeft, Plus, X } from "lucide-react";
import { useState } from "react";
import type { InviteDraft } from "@/features/onboarding/components/onboarding-wizard";
import { Button } from "@/shared/components/ui/button";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";

export function InviteStep({
  pending,
  onBack,
  onFinish,
}: {
  pending: boolean;
  onBack: () => void;
  onFinish: (invites: InviteDraft[]) => void;
}) {
  const [rows, setRows] = useState<InviteDraft[]>([{ email: "", role: "member" }]);

  const MAX_INVITES = 10;

  function addRow() {
    if (rows.length >= MAX_INVITES) return;
    setRows((r) => [...r, { email: "", role: "member" }]);
  }

  function update(i: number, patch: Partial<InviteDraft>) {
    setRows((r) => r.map((row, idx) => (idx === i ? { ...row, ...patch } : row)));
  }

  function remove(i: number) {
    setRows((r) => (r.length === 1 ? r : r.filter((_, idx) => idx !== i)));
  }

  function isValidEmail(e: string) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e.trim());
  }

  function handleFinish() {
    const valid = rows.filter((r) => r.email.trim() && isValidEmail(r.email));
    onFinish(valid.length ? valid : []);
  }

  return (
    <div className="space-y-6">
      <div>
        <h1
          id="ob-step-heading"
          tabIndex={-1}
          className="text-xl font-semibold tracking-tight outline-none"
        >
          Invite teammates
        </h1>
        <p className="text-sm text-muted-foreground">
          Add colleagues to collaborate on visibility tracking and reports. You can invite more
          later from Settings → Members.
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <Label>Email addresses</Label>
        {rows.map((row, i) => {
          const trimmed = row.email.trim();
          const invalid = trimmed.length > 0 && !isValidEmail(row.email);
          const rowKey = row.email ? `invite-${row.email}` : `invite-${i}`;
          return (
            <div key={rowKey} className="flex flex-wrap items-center gap-2">
              <Input
                type="email"
                value={row.email}
                placeholder="teammate@company.com"
                className={`min-w-0 basis-full sm:flex-1 sm:basis-0 ${invalid ? "border-destructive focus-visible:ring-destructive" : ""}`}
                aria-label={`Email address ${i + 1}`}
                aria-invalid={invalid || undefined}
                onChange={(e) => update(i, { email: e.target.value })}
                disabled={pending}
              />
              <Select
                value={row.role}
                onValueChange={(v) => update(i, { role: v as InviteDraft["role"] })}
                disabled={pending}
              >
                <SelectTrigger size="sm" className="w-28" aria-label={`Role for invite ${i + 1}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">Member</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => remove(i)}
                disabled={pending || rows.length === 1}
              >
                <X className="size-4" />
              </Button>
            </div>
          );
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={addRow}
          disabled={pending || rows.length >= MAX_INVITES}
          className="self-start"
        >
          <Plus className="mr-1 size-4" /> Add another
        </Button>
        {rows.length >= MAX_INVITES ? (
          <p className="text-xs text-muted-foreground">
            Maximum {MAX_INVITES} invites at onboarding.
          </p>
        ) : null}
      </div>

      {/* One clear primary action on its own full-width row; the two quieter
          actions share the row below and wrap if the screen is too narrow. */}
      <div className="flex flex-col gap-3 pt-2" data-testid="onboarding-actions">
        <Button
          onClick={handleFinish}
          disabled={pending}
          size="lg"
          className="w-full"
          data-testid="onboarding-finish"
        >
          {pending ? "Saving…" : "Finish & Go to App"}
        </Button>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button type="button" variant="ghost" onClick={onBack} disabled={pending}>
            <ArrowLeft className="mr-1 size-4" /> Back
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => onFinish([])}
            disabled={pending}
            data-testid="onboarding-skip-invites"
          >
            Skip for now
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Invites are sent by email (best-effort). Teammates join after accepting. You can invite more
        anytime from Settings → Members.
      </p>
      {pending ? (
        <div className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
          <span>Saving workspace and sending invites…</span>
        </div>
      ) : null}
    </div>
  );
}
