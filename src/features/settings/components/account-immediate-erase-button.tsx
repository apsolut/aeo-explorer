"use client";

import { toast } from "sonner";
import { requestAccountImmediateErase } from "@/features/settings/actions";
import { TypeToConfirmDialog } from "@/shared/components/forms/type-to-confirm-dialog";
import { Button } from "@/shared/components/ui/button";

/**
 * The IMMEDIATE-erasure (GDPR Art.17) escape hatch for an account — shared by the
 * danger zone and the pending-deletion gate. Higher friction than the scheduled
 * delete: type-to-confirm AND an emailed token link (the action only arms the
 * link; opening it does the erase). Bypasses the grace window.
 */
export function AccountImmediateEraseButton({ email }: { email: string }) {
  return (
    <TypeToConfirmDialog
      title="Erase your account immediately?"
      description="This skips the remaining recovery window and cannot be undone. We'll email you a confirmation link — opening it permanently erases your account right away."
      confirmationValue={email}
      confirmationLabel={`Type your email (${email}) to confirm`}
      matchMode="ci"
      confirmLabel="Email me the confirmation link"
      onConfirm={async () => {
        const result = await requestAccountImmediateErase();
        if (!result.ok) {
          toast.error(result.error);
          throw new Error(result.error);
        }
        if (!result.data.sent) {
          const slugs = result.data.soleOwnedSlugs.join(", ");
          toast.error(
            `You are the sole owner of: ${slugs}. Delete or transfer those workspaces first.`,
          );
          throw new Error("sole-owner refusal");
        }
        toast.success("Check your email to confirm immediate erasure");
      }}
    >
      <Button variant="ghost" size="sm" className="text-muted-foreground hover:text-destructive">
        Erase immediately instead
      </Button>
    </TypeToConfirmDialog>
  );
}
