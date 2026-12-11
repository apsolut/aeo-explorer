"use client";

import { DefaultErrorFallback } from "@/shared/components";

/**
 * Global error boundary (Phase 10). Catches errors outside the root layout.
 * Same friendly fallback as root error.tsx.
 */
export default function GlobalError({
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
