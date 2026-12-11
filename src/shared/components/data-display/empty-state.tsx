import type * as React from "react";
import { cn } from "@/shared/lib/utils";

/**
 * Empty state that names the action (design-system §6.6/§7): dashed hairline,
 * centered, quiet. Pass the primary next step into `action`.
 */
export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      data-slot="empty-state"
      data-testid="empty-state"
      className={cn(
        "flex flex-col items-center justify-center gap-1.5 rounded-[18px] border border-dashed bg-card px-6 py-12 text-center",
        className,
      )}
      {...props}
    >
      {icon ? (
        <div className="mb-2 flex size-11 items-center justify-center rounded-xl bg-violet-soft text-violet [&_svg:not([class*='size-'])]:size-5">
          {icon}
        </div>
      ) : null}
      <p className="text-base font-bold">{title}</p>
      {description ? (
        <p className="max-w-md text-sm leading-relaxed text-muted-foreground">{description}</p>
      ) : null}
      {action ? (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">{action}</div>
      ) : null}
    </div>
  );
}
