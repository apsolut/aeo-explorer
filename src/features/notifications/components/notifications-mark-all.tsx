"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { markAllNotificationsRead } from "@/features/notifications/actions";
import { Button } from "@/shared/components/ui/button";

/** Page-level "Mark all read" island (the notifications page is a server component). */
export function NotificationsMarkAll({ orgSlug }: { orgSlug: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          // The action settles to { ok: false, error } instead of throwing —
          // surface failures instead of silently pretending it worked (F40).
          try {
            const res = await markAllNotificationsRead(orgSlug, {});
            if (!res.ok) {
              toast.error(res.error || "Couldn't mark notifications as read.");
              return;
            }
            router.refresh();
          } catch {
            toast.error("Couldn't mark notifications as read.");
          }
        })
      }
    >
      Mark all read
    </Button>
  );
}
