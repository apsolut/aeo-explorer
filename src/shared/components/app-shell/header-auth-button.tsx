"use client";

import Link from "next/link";
import { useSession } from "@/lib/auth/client";
import { Button } from "@/shared/components/ui/button";

/**
 * Session-aware CTA for the public header. Client-side on purpose: keeps the
 * marketing pages statically rendered while the button adapts after hydration.
 */
export function HeaderAuthButton() {
  const { data: session, isPending } = useSession();
  if (isPending) {
    return (
      <Button size="sm" variant="ghost" disabled>
        …
      </Button>
    );
  }
  if (session) {
    return (
      <Button asChild size="sm">
        <Link href="/app">Open dashboard</Link>
      </Button>
    );
  }
  return (
    <Button asChild size="sm">
      <Link href="/auth/sign-in">Sign in</Link>
    </Button>
  );
}
