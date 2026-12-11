import type * as React from "react";
import { cn } from "@/shared/lib/utils";

/**
 * Detail-page scaffold (design-system §7 Data display): header with title,
 * description and actions; main content slot (typically Tabs); optional meta
 * aside on the right, separated by a hairline on large screens.
 */
export function DetailShell({
  title,
  description,
  actions,
  meta,
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  /** Right-hand metadata column (key/value facts, owners, timestamps). */
  meta?: React.ReactNode;
}) {
  return (
    <div data-slot="detail-shell" className={cn("space-y-6", className)} {...props}>
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
        <div className="min-w-0 space-y-1">
          <h1 className="break-words text-xl font-semibold tracking-tight">{title}</h1>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {actions ? (
          <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">{actions}</div>
        ) : null}
      </header>
      {meta ? (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
          <div className="min-w-0">{children}</div>
          <aside className="space-y-4 lg:border-l lg:pl-6">{meta}</aside>
        </div>
      ) : (
        <div className="min-w-0">{children}</div>
      )}
    </div>
  );
}

/** Small helper for the meta aside: a label/value fact. */
export function DetailMetaItem({
  label,
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & { label: string }) {
  return (
    <div data-slot="detail-meta-item" className={cn("space-y-0.5", className)} {...props}>
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="text-sm">{children}</div>
    </div>
  );
}
