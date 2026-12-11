import { Spinner } from "@/shared/components";

/**
 * Root-level loading (AGENT 13-ERROR-RESILIENCE).
 * Complements workspace loading.tsx and error boundaries.
 * Prevents flashes on top-level routes (marketing, auth, etc).
 */
export default function RootLoading() {
  return (
    <div className="min-h-dvh flex items-center justify-center p-6">
      <div className="flex items-center gap-3 text-sm text-muted-foreground">
        <Spinner className="size-4" /> Loading…
      </div>
    </div>
  );
}
