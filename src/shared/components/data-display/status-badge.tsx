import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/shared/lib/utils";

/**
 * Status enum → token tint (design-system §7 Data display). `info` uses the
 * ring token: per §3 the accent is reserved for links/selection/focus/info.
 */
const statusBadgeVariants = cva(
  "inline-flex h-5 w-fit shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium whitespace-nowrap tabular-nums",
  {
    variants: {
      status: {
        success: "bg-success/10 text-success",
        warning: "bg-warning/10 text-warning",
        destructive: "bg-destructive/10 text-destructive",
        muted: "bg-muted text-muted-foreground",
        info: "bg-ring/10 text-ring",
      },
    },
    defaultVariants: {
      status: "muted",
    },
  },
);

export type StatusBadgeStatus = NonNullable<VariantProps<typeof statusBadgeVariants>["status"]>;

export function StatusBadge({
  status,
  className,
  children,
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof statusBadgeVariants>) {
  return (
    <span
      data-slot="status-badge"
      data-status={status}
      className={cn(statusBadgeVariants({ status }), className)}
      {...props}
    >
      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
      {children}
    </span>
  );
}
