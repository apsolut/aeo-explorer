"use client";

import { toast } from "sonner";
import type { ActionResult } from "@/shared/lib/action";

/**
 * Toast an ActionResult (design-system §7 Feedback): success → success toast,
 * error → error toast with the first field error as detail. Returns a type
 * guard so callers can branch:
 *
 *   const result = await renameOrg(slug, values);
 *   if (toastResult(result, "Workspace renamed.")) router.refresh();
 */
export function toastResult<O>(
  result: ActionResult<O>,
  successMessage = "Saved.",
): result is Extract<ActionResult<O>, { ok: true }> {
  if (result.ok) {
    toast.success(successMessage);
    return true;
  }
  const detail = result.fieldErrors ? Object.values(result.fieldErrors).flat()[0] : undefined;
  toast.error(result.error, detail ? { description: detail } : undefined);
  return false;
}
