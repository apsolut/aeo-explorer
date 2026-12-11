"use client";

import { RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Button } from "@/shared/components/ui/button";

/** Re-runs the server component queries for the current tab. */
export function RefreshButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button variant="outline" disabled={pending} onClick={() => start(() => router.refresh())}>
      <RefreshCw aria-hidden="true" className={pending ? "animate-spin" : undefined} />
      Refresh
    </Button>
  );
}
