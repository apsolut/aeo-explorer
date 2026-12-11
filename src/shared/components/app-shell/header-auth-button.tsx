"use client";

import Link from "next/link";
import { useSession } from "@/lib/auth/client";
import { LIVE_PREVIEW_HREF, LIVE_PREVIEW_LABEL } from "@/lib/config/links";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";

/**
 * Session-aware CTAs for the public header. Client-side on purpose: keeps the
 * marketing pages statically rendered while the buttons adapt after hydration.
 *
 * - Signed in: one coral pill, "Open dashboard" (/app).
 * - Signed out (and while the session is pending): quiet ghost "Sign in"
 *   (/auth/sign-in) + one coral pill "Explore live preview" (/auth/sign-up).
 *
 * `layout="desktop"` renders inline buttons for the top bar; `layout="mobile"`
 * renders the stacked full-width block for the mobile menu.
 */
export function HeaderAuthButton({ layout = "desktop" }: { layout?: "desktop" | "mobile" }) {
  const { data: session, isPending } = useSession();
  const signedIn = !isPending && Boolean(session);
  const mobile = layout === "mobile";

  return (
    <div
      aria-busy={isPending || undefined}
      className={cn(
        "transition-opacity duration-200",
        isPending && "opacity-80",
        mobile ? "flex flex-col gap-2" : "flex items-center gap-1.5",
      )}
    >
      {signedIn ? (
        <Button
          asChild
          size={mobile ? "lg" : "sm"}
          className={cn("rounded-full", mobile ? "w-full" : "px-4")}
        >
          <Link href="/app">Open dashboard</Link>
        </Button>
      ) : (
        <>
          <Button
            asChild
            size={mobile ? "lg" : "sm"}
            variant="ghost"
            className={cn("rounded-full", mobile ? "w-full" : "px-3.5")}
          >
            <Link href="/auth/sign-in">Sign in</Link>
          </Button>
          <Button
            asChild
            size={mobile ? "lg" : "sm"}
            className={cn("rounded-full", mobile ? "w-full" : "px-4")}
          >
            <Link href={LIVE_PREVIEW_HREF}>{LIVE_PREVIEW_LABEL}</Link>
          </Button>
        </>
      )}
    </div>
  );
}
