import { LoaderCircleIcon } from "lucide-react";
import type * as React from "react";
import { cn } from "@/shared/lib/utils";

/** Inline loading indicator. Sized via className (`size-*`); inherits currentColor. */
export function Spinner({ className, ...props }: React.ComponentProps<typeof LoaderCircleIcon>) {
  return (
    <LoaderCircleIcon
      role="status"
      aria-label="Loading"
      className={cn("size-4 animate-spin", className)}
      {...props}
    />
  );
}
