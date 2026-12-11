import Link from "next/link";
import { EmptyState } from "@/shared/components";
import { Button } from "@/shared/components/ui/button";

/**
 * Root not-found boundary (AGENT 13-ERROR-RESILIENCE).
 * Complements error.tsx / global-error.tsx.
 * Friendly, never leaks, consistent with canonical EmptyState UX.
 * Covers org slugs, chat threads, notes, admin, and any 404 from notFound().
 * Links back to safe dashboard entry.
 */
export default function NotFound() {
  return (
    <div className="min-h-dvh flex items-center justify-center bg-background p-6">
      <EmptyState
        title="Page not found"
        description="The workspace, thread, or resource you’re looking for doesn’t exist or you don’t have access."
        action={
          <Button asChild size="sm" variant="default">
            <Link href="/app">Go to dashboard</Link>
          </Button>
        }
      />
    </div>
  );
}
