"use client";

import { type ReactNode, useState, useTransition } from "react";
import { CopyButton } from "@/shared/components/data-display/copy-button";
import { Spinner } from "@/shared/components/feedback/spinner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/shared/components/ui/alert-dialog";
import { Field, FieldLabel } from "@/shared/components/ui/field";
import { Input } from "@/shared/components/ui/input";

/**
 * Destructive confirmation that requires TYPING the exact handle/name before
 * the action enables (anti-fat-finger). Same pending/transition contract as
 * ConfirmDialog — onConfirm is awaited with a spinner, closes on success, stays
 * open on failure. Use for Tier-1+ destructive ops (workspace/account delete).
 */
export function TypeToConfirmDialog({
  title,
  description,
  confirmationValue,
  confirmationLabel,
  matchMode = "exact",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  children,
}: {
  title: string;
  description: string;
  /** The exact string the user must type (e.g. the workspace handle / email). */
  confirmationValue: string;
  confirmationLabel?: ReactNode;
  matchMode?: "exact" | "ci";
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  /** Trigger element (rendered via asChild). */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [pending, startTransition] = useTransition();

  const target = confirmationValue.trim();
  const matches =
    matchMode === "ci"
      ? typed.trim().toLowerCase() === target.toLowerCase()
      : typed.trim() === target;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (pending) return;
        setOpen(next);
        if (!next) setTyped("");
      }}
    >
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <Field>
          <FieldLabel htmlFor="ttc-input">
            {confirmationLabel ?? "Type the following to confirm"}
          </FieldLabel>
          {/* The phrase gets its own wrapping block + copy button: scrubbed
              account emails run to 40 random characters, and a value you can
              neither read nor retype is a lock with no key, not a safeguard. */}
          <div className="flex items-center gap-1.5">
            <code className="min-w-0 flex-1 rounded-md border bg-muted px-2 py-1.5 font-mono text-xs break-all text-foreground select-all">
              {confirmationValue}
            </code>
            <CopyButton value={confirmationValue} title="Copy confirmation text" />
          </div>
          <Input
            id="ttc-input"
            value={typed}
            autoComplete="off"
            spellCheck={false}
            autoFocus
            aria-invalid={typed.length > 0 && !matches ? true : undefined}
            onChange={(e) => setTyped(e.target.value)}
          />
        </Field>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending || !matches}
            onClick={(event) => {
              event.preventDefault();
              startTransition(async () => {
                try {
                  await onConfirm();
                  setOpen(false);
                  setTyped("");
                } catch (error) {
                  // Keep the dialog open; the caller surfaces the failure.
                  console.error("TypeToConfirmDialog onConfirm failed:", error);
                }
              });
            }}
          >
            {pending ? <Spinner className="size-3.5" /> : null}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
