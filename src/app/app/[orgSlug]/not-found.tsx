import Link from "next/link";
import { EmptyState } from "@/shared/components";
import { Button } from "@/shared/components/ui/button";
import { OrgBackButton } from "./back-button";

/**
 * Workspace-scoped not-found (AGENT 13-ERROR-RESILIENCE).
 * Catches notFound() from getAppContext (bad slug cross-tenant), bad thread/note ids, etc.
 * Keeps user inside workspace context with canonical link back to monitor/dashboard.
 *
 * IMPORTANT: No event handlers directly in this file's JSX. Interactive "Back"
 * is provided by OrgBackButton (dedicated "use client" island) to avoid
 * "Event handlers cannot be passed to Client Component props" during RSC
 * serialization of the not-found boundary (which is coordinated server-side).
 */
export default function OrgNotFound() {
  return (
    <div className="max-w-6xl mx-auto p-6">
      <EmptyState
        title="Not found in workspace"
        description="This page, thread, note or sub-resource was not found (or belongs to another workspace)."
        action={
          <div className="flex gap-2">
            <Button asChild size="sm" variant="default">
              <Link href="/app">Dashboard home</Link>
            </Button>
            <OrgBackButton />
          </div>
        }
      />
    </div>
  );
}
