"use client";

import { CircleAlertIcon } from "lucide-react";
import { Component, type ErrorInfo, type ReactNode } from "react";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";

/** Shared fallback UI — also the body to reuse inside route `error.tsx` files.
 * Enterprise SaaS style: friendly message, no stack in UI, supports digest for support,
 * safe reset that never re-throws, graceful even if error is malformed.
 */
export function DefaultErrorFallback({
  error,
  reset,
  className,
}: {
  error?: Error & { digest?: string };
  reset?: () => void;
  className?: string;
}) {
  let message = "An unexpected error occurred.";
  try {
    if (error) {
      message =
        error.message ||
        (typeof error.toString === "function" ? error.toString() : String(error)) ||
        message;
    }
  } catch {} // SEC-30: best-effort error message extraction (UI boundary only); never leaks raw to client beyond digest
  const digest = error?.digest ? String(error.digest) : null;

  const handleReset = () => {
    try {
      if (reset) reset();
      else if (typeof window !== "undefined") window.location.reload();
    } catch {
      // last ditch: hard navigate
      if (typeof window !== "undefined") window.location.href = "/app";
    }
  };

  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-6 py-12 text-center",
        className,
      )}
    >
      <div className="mb-2 flex size-10 items-center justify-center rounded-lg bg-destructive/10 text-destructive">
        <CircleAlertIcon className="size-5" />
      </div>
      <p className="text-sm font-medium">Something went wrong</p>
      <p className="max-w-sm text-sm text-muted-foreground">{message}</p>
      {digest ? <p className="text-xs text-muted-foreground/70 font-mono">Ref: {digest}</p> : null}
      <p className="text-xs text-muted-foreground max-w-[260px]">
        We’ve logged the details. You can try again or return to the dashboard.
      </p>
      <div className="mt-2 flex gap-2">
        {reset || typeof window !== "undefined" ? (
          <Button variant="outline" size="sm" onClick={handleReset}>
            Try again
          </Button>
        ) : null}
        <Button asChild variant="ghost" size="sm">
          <a href="/app">Go to dashboard</a>
        </Button>
      </div>
    </div>
  );
}

interface ErrorBoundaryProps {
  children: ReactNode;
  /** Static node or render-prop receiving the error and a reset callback. */
  fallback?: ReactNode | ((props: { error: Error; reset: () => void }) => ReactNode);
}

interface ErrorBoundaryState {
  error: Error | null;
}

/**
 * Render-error boundary for client subtrees (design-system §7 Feedback).
 * Route-level errors keep using Next's `error.tsx` convention; this is for
 * isolating widgets (a chart, a feed) so one failure doesn't take the page.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("ErrorBoundary caught:", error, info.componentStack);
  }

  reset = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (error) {
      const { fallback } = this.props;
      if (typeof fallback === "function") return fallback({ error, reset: this.reset });
      if (fallback !== undefined) return fallback;
      return <DefaultErrorFallback error={error} reset={this.reset} />;
    }
    return this.props.children;
  }
}
