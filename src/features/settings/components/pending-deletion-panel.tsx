"use client";

import { useParams, useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import {
  cancelWorkspaceDeletion,
  requestWorkspaceImmediateErase,
} from "@/features/settings/actions";
import { Spinner } from "@/shared/components/feedback/spinner";
import { Button } from "@/shared/components/ui/button";

/**
 * Full-screen takeover while a workspace is in its deletion grace window
 * (Phase 9b): the org layout renders this INSTEAD of children, so no feature
 * surface is reachable on a workspace that is about to be erased. Owners get
 * the cancel escape hatch; everyone else sees the schedule.
 */
export function PendingDeletionPanel({
  scheduledFor,
  canCancel,
}: {
  /** Formatted date the hard delete becomes due. */
  scheduledFor: string;
  canCancel: boolean;
}) {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <div className="flex max-w-md flex-col items-center gap-4 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            className="size-6"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126Z"
            />
            <circle cx="12" cy="17" r="0.75" fill="currentColor" stroke="none" />
          </svg>
        </div>
        <div className="flex flex-col gap-1.5">
          <h1 className="text-lg font-semibold tracking-tight">Workspace scheduled for deletion</h1>
          <p className="text-sm text-muted-foreground">
            This workspace and all of its data will be permanently deleted on{" "}
            <span className="font-medium text-foreground">{scheduledFor}</span>.
            {canCancel
              ? " As an owner, you can cancel the deletion until then."
              : " Contact a workspace owner to cancel."}
          </p>
        </div>
        {canCancel ? (
          <Button
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await cancelWorkspaceDeletion(orgSlug, {});
                if (result.ok) {
                  toast.success("Workspace deletion cancelled");
                  router.refresh();
                } else {
                  toast.error(result.error);
                }
              })
            }
          >
            {pending ? <Spinner className="size-3.5" /> : null}
            Cancel deletion
          </Button>
        ) : null}

        {canCancel ? (
          <Button
            variant="outline"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await requestWorkspaceImmediateErase(orgSlug, {});
                if (result.ok) {
                  toast.success("Check your email to confirm immediate erasure.");
                  router.refresh();
                } else {
                  toast.error(result.error);
                }
              })
            }
          >
            {pending ? <Spinner className="size-3.5" /> : null}
            Erase immediately instead
          </Button>
        ) : null}
      </div>
    </div>
  );
}
