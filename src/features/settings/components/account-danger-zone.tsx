"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { cancelAccountDeletion, requestAccountDeletion } from "@/features/settings/actions";
import { TypeToConfirmDialog } from "@/shared/components/forms/type-to-confirm-dialog";
import { Button } from "@/shared/components/ui/button";
import { AccountImmediateEraseButton } from "./account-immediate-erase-button";

/**
 * Account danger zone (Phase 9b): SCHEDULED + reversible self-deletion, mirroring
 * the workspace danger zone. Requesting it sets a grace window (the full-screen
 * gate then appears on every app route); cancelling reverts it. A sole-owner
 * refusal comes back as data with the blocking workspace slugs. Immediate
 * erasure is only offered as a secondary step once a deletion is scheduled.
 */
export function AccountDangerZone({
  email,
  graceDays,
  pendingDeleteAfter,
}: {
  email: string;
  graceDays: number;
  /** Formatted scrub date when a deletion is already scheduled. */
  pendingDeleteAfter: string | null;
}) {
  const router = useRouter();

  if (pendingDeleteAfter) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">
          Your account is scheduled for permanent deletion on{" "}
          <span className="font-medium text-foreground">{pendingDeleteAfter}</span>. Until then
          nothing is erased and you can cancel.
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              const result = await cancelAccountDeletion();
              if (result.ok) {
                toast.success("Account deletion cancelled");
                router.refresh();
              } else {
                toast.error(result.error);
              }
            }}
          >
            Cancel deletion
          </Button>
          <AccountImmediateEraseButton email={email} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted-foreground">
        Schedules your account for deletion: your name and email are anonymized, sign-in is
        disabled, and you are removed from all workspaces. Your account stays recoverable for{" "}
        {graceDays} days, then it is permanently scrubbed. Workspaces you solely own must be deleted
        or handed over first.
      </p>
      <TypeToConfirmDialog
        title="Delete your account?"
        description={`Your account will be permanently scrubbed after a ${graceDays}-day grace period. Until then you can cancel and keep everything; if you need your data gone sooner, an immediate-erase option appears once the deletion is scheduled.`}
        confirmationValue={email}
        confirmationLabel={`Type your email (${email}) to confirm`}
        matchMode="ci"
        confirmLabel="Schedule deletion"
        onConfirm={async () => {
          const result = await requestAccountDeletion();
          if (!result.ok) {
            toast.error(result.error);
            throw new Error(result.error);
          }
          if (!result.data.scheduled) {
            const slugs = result.data.soleOwnedSlugs.join(", ");
            toast.error(
              `You are the sole owner of: ${slugs}. Delete or transfer those workspaces first.`,
            );
            throw new Error("sole-owner refusal");
          }
          toast.success("Account scheduled for deletion");
          router.refresh();
        }}
      >
        <Button variant="destructive">Delete account</Button>
      </TypeToConfirmDialog>
    </div>
  );
}
