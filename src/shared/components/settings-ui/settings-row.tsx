import type * as React from "react";
import { cn } from "@/shared/lib/utils";

/**
 * One settings row (design-system §7 Settings): label + description left,
 * control slot right, hairline divider between siblings. Children = control.
 */
export function SettingsRow({
  label,
  description,
  children,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  label: string;
  description?: string;
}) {
  return (
    <div
      data-slot="settings-row"
      className={cn(
        "grid gap-x-6 gap-y-2 border-b py-4 first:pt-0 last:border-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center",
        className,
      )}
      {...props}
    >
      <div className="min-w-0 space-y-0.5">
        <p className="text-sm font-medium">{label}</p>
        {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="flex items-center gap-2 sm:justify-end">{children}</div>
    </div>
  );
}
