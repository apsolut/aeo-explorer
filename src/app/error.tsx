"use client";

import { DefaultErrorFallback } from "@/shared/components";

/**
 * Root error boundary for the app (Phase 10 hardening).
 * Catches errors in server components / layouts / pages that bubble up.
 * Reuses the shared DefaultErrorFallback (also used in the client ErrorBoundary).
 * Friendly, non-leaking UI for production dashboards.
 */
export default function RootError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <div className="min-h-dvh flex items-center justify-center bg-background p-6">
          <DefaultErrorFallback error={error} reset={reset} />
        </div>
      </body>
    </html>
  );
}
