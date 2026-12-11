"use client";

import { useRouter } from "next/navigation";
import { authClient } from "@/lib/auth/client";

/** Footer sign-out for the onboarding shell (reuses the UserMenu pattern). */
export function SignOutLink() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="transition-colors hover:text-foreground"
      onClick={async () => {
        await authClient.signOut();
        // Hard nav: consistent with UserMenu, prevents session timing / stale client state after signOut.
        if (typeof window !== "undefined") {
          window.location.href = "/auth/sign-in";
        } else {
          router.push("/auth/sign-in");
          router.refresh();
        }
      }}
    >
      Sign out
    </button>
  );
}
