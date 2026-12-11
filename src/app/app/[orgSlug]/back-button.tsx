"use client";

import { Button } from "@/shared/components/ui/button";

/**
 * Client-only Back button for org-scoped not-found boundary.
 * Extracted to a dedicated "use client" module so that not-found.tsx (rendered
 * via Next.js server not-found handler) can safely include an interactive element
 * without passing an event handler function across the RSC serialization boundary
 * into a Client Component (Button + asChild).
 *
 * Using direct onClick on Button (client) is the correct pattern here.
 * No href="#" + onClick on a slotted <a> child.
 */
export function OrgBackButton() {
  return (
    <Button
      size="sm"
      variant="outline"
      onClick={(e) => {
        e.preventDefault();
        if (typeof window !== "undefined") {
          window.history.back();
        }
      }}
    >
      Back
    </Button>
  );
}
