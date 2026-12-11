"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { cancelAccountDeletion } from "@/features/settings/actions";
import { Spinner } from "@/shared/components/feedback/spinner";
import { Button } from "@/shared/components/ui/button";
import { AccountImmediateEraseButton } from "./account-immediate-erase-button";

/**
 * Full-screen takeover while the signed-in USER is in their account-deletion
 * grace window (Phase 9b): the org layout renders this INSTEAD of the whole
 * shell, so a pending-deletion account can only reverse the deletion (or, once
 * wired, erase immediately). Mirrors the workspace PendingDeletionPanel.
 */
export function AccountPendingDeletionPanel({
  scheduledFor,
  email,
}: {
  /** Formatted date the account scrub becomes due. */
  scheduledFor: string;
  email: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <div className="flex min-h-dvh items-center justify-center bg-muted/30 p-6">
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
          <h1 className="text-lg font-semibold tracking-tight">Account scheduled for deletion</h1>
          <p className="text-sm text-muted-foreground">
            Your account and access are scheduled to be permanently scrubbed on{" "}
            <span className="font-medium text-foreground">{scheduledFor}</span>. Nothing is erased
            yet — keep your account to cancel and return.
          </p>
        </div>
        <Button
          disabled={pending}
          onClick={() =>
            startTransition(async () => {
              const result = await cancelAccountDeletion();
              if (result.ok) {
                toast.success("Account deletion cancelled");
                router.refresh();
              } else {
                toast.error(result.error);
              }
            })
          }
        >
          {pending ? <Spinner className="size-3.5" /> : null}
          Keep my account
        </Button>
        <AccountImmediateEraseButton email={email} />
      </div>
    </div>
  );
}
