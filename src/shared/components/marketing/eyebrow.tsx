import type * as React from "react";

import { cn } from "@/shared/lib/utils";

/**
 * Numbered section overline in the Attio register: "[01] Label / Sublabel".
 * Mono index, ink label, muted sublabel — pure typography, no color fields.
 */
export function Eyebrow({
  number,
  label,
  sublabel,
  className,
  ...props
}: React.ComponentProps<"p"> & {
  /** Section index; numbers are zero-padded ("1" renders as "[01]"). */
  number?: number | string;
  label: string;
  sublabel?: string;
}) {
  const index = typeof number === "number" ? String(number).padStart(2, "0") : number;
  return (
    <p
      className={cn(
        "flex flex-wrap items-baseline gap-x-2 font-mono text-xs font-medium tracking-widest uppercase",
        className,
      )}
      {...props}
    >
      {index ? (
        <span aria-hidden="true" className="text-muted-foreground tabular-nums">
          [{index}]
        </span>
      ) : null}
      <span className="text-foreground">{label}</span>
      {sublabel ? (
        <span className="text-muted-foreground">
          <span aria-hidden="true">/&nbsp;</span>
          {sublabel}
        </span>
      ) : null}
    </p>
  );
}
