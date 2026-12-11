"use client";

import { useParams, useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  cancelWorkspaceDeletion,
  requestWorkspaceDeletion,
  requestWorkspaceImmediateErase,
} from "@/features/settings/actions";
import { TypeToConfirmDialog } from "@/shared/components/forms/type-to-confirm-dialog";
import { Button } from "@/shared/components/ui/button";

/**
 * Workspace danger zone (Phase 9b) — rendered owner-only by the page
 * (org:delete gate; the server action re-checks regardless). There is ONE
 * primary delete flow (scheduled, with a grace window); immediate erasure is
 * only offered as a secondary step once a deletion is already scheduled.
 * While a deletion is pending the layout shows the full-screen panel, so the
 * pending branch here is mostly a safety net for direct navigation.
 */
export function OrgDangerZone({
  graceDays,
  pendingDeleteAfter,
}: {
  graceDays: number;
  /** Formatted hard-delete date when a deletion is already scheduled. */
  pendingDeleteAfter: string | null;
}) {
  const { orgSlug } = useParams<{ orgSlug: string }>();
  const router = useRouter();

  if (pendingDeleteAfter) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-muted-foreground">
          This workspace is scheduled for permanent deletion on{" "}
          <span className="font-medium text-foreground">{pendingDeleteAfter}</span>. Until then
          nothing is erased and an owner can cancel.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="outline"
            onClick={async () => {
              const result = await cancelWorkspaceDeletion(orgSlug, {});
              if (result.ok) {
                toast.success("Workspace deletion cancelled");
                router.refresh();
              } else {
                toast.error(result.error);
              }
            }}
          >
            Cancel deletion
          </Button>
          <TypeToConfirmDialog
            title="Erase this workspace immediately?"
            description="This skips the remaining recovery window and cannot be undone. We'll email you a confirmation link — opening it permanently erases the workspace and cancels any subscription right away."
            confirmationValue={orgSlug}
            confirmationLabel={`Type ${orgSlug} to confirm`}
            confirmLabel="Email me the confirmation link"
            onConfirm={async () => {
              const result = await requestWorkspaceImmediateErase(orgSlug, {});
              if (!result.ok) {
                toast.error(result.error);
                throw new Error(result.error);
              }
              toast.success("Check your email to confirm immediate deletion");
            }}
          >
            <Button
              variant="ghost"
              size="sm"
              className="text-muted-foreground hover:text-destructive"
            >
              Erase immediately instead
            </Button>
          </TypeToConfirmDialog>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-3">
      <p className="text-sm text-muted-foreground">
        Deletes this workspace and all of its data — tracked queries, visibility runs, citations,
        competitors, action plans, members, chats, and notes. The workspace stays recoverable for{" "}
        {graceDays} days, then everything is permanently erased.
      </p>
      <TypeToConfirmDialog
        title="Delete this workspace?"
        description={`All workspace data — tracked queries, visibility runs, citations, competitors, action plans, and members — will be permanently deleted after a ${graceDays}-day grace period. Until then, an owner can cancel; if you need it gone sooner, an immediate-erase option appears once the deletion is scheduled.`}
        confirmationValue={orgSlug}
        confirmationLabel={`Type ${orgSlug} to confirm`}
        confirmLabel="Delete workspace"
        onConfirm={async () => {
          const result = await requestWorkspaceDeletion(orgSlug, {});
          if (!result.ok) {
            toast.error(result.error);
            throw new Error(result.error);
          }
          toast.success("Workspace scheduled for deletion");
          router.refresh();
        }}
      >
        <Button variant="destructive">Delete workspace</Button>
      </TypeToConfirmDialog>
    </div>
  );
}
