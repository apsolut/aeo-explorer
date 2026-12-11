"use client";

import { type ReactNode, useState, useTransition } from "react";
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

/**
 * Destructive confirmation pattern (design-system §7 Forms): pass the trigger
 * as children; `onConfirm` is awaited with a pending spinner, the dialog
 * closes on success and stays open on failure (surface errors via toast).
 *
 *   <ConfirmDialog title="Delete note?" description="This cannot be undone."
 *     confirmLabel="Delete" onConfirm={async () => { ... }}>
 *     <Button variant="destructive">Delete</Button>
 *   </ConfirmDialog>
 */
export function ConfirmDialog({
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  onConfirm,
  children,
}: {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void | Promise<void>;
  /** Trigger element (rendered via asChild). */
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!pending) setOpen(next);
      }}
    >
      <AlertDialogTrigger asChild>{children}</AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={pending}>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={pending}
            onClick={(event) => {
              event.preventDefault();
              startTransition(async () => {
                try {
                  await onConfirm();
                  setOpen(false);
                } catch (error) {
                  // Keep the dialog open; the caller surfaces the failure.
                  console.error("ConfirmDialog onConfirm failed:", error);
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
