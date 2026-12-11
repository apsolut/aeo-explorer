import type * as React from "react";

import { cn } from "@/shared/lib/utils";

/**
 * Monochrome customer/wordmark strip. Placeholder wordmarks render as text —
 * muted, grayscale, evenly spaced — so the row stays on-token in every theme.
 */
export function LogoRow({
  label,
  logos,
  className,
  ...props
}: React.ComponentProps<"div"> & {
  /** Optional overline, e.g. "Built with the kit". */
  label?: string;
  /** Wordmark names rendered as monochrome text logos. */
  logos: string[];
}) {
  return (
    <div className={cn("flex flex-col items-center gap-7", className)} {...props}>
      {label ? (
        <p className="font-mono text-xs font-medium tracking-widest text-muted-foreground uppercase">
          {label}
        </p>
      ) : null}
      <ul className="flex flex-wrap items-baseline justify-center gap-x-12 gap-y-5">
        {logos.map((name) => (
          <li
            key={name}
            className="text-lg font-semibold tracking-tight text-muted-foreground/60 select-none"
          >
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}
