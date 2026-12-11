import type * as React from "react";

import { cn } from "@/shared/lib/utils";

/**
 * Closing call-to-action panel: centered heading on a barely-tinted neutral
 * card with primary + secondary button slots and a tertiary text link below.
 */
export function CTASection({
  heading,
  description,
  primary,
  secondary,
  tertiary,
  className,
  ...props
}: React.ComponentProps<"section"> & {
  heading: React.ReactNode;
  description?: React.ReactNode;
  primary?: React.ReactNode;
  secondary?: React.ReactNode;
  /** Quiet text link rendered under the buttons. */
  tertiary?: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        "flex flex-col items-center gap-5 rounded-[24px] border bg-card px-6 py-16 text-center shadow-md fg-headline sm:py-20",
        className,
      )}
      {...props}
    >
      <h2 className="max-w-2xl text-3xl font-extrabold tracking-[-0.025em] text-balance sm:text-4xl">
        {heading}
      </h2>
      {description ? (
        <p className="max-w-xl leading-relaxed text-balance text-muted-foreground">{description}</p>
      ) : null}
      {primary || secondary ? (
        <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
          {primary}
          {secondary}
        </div>
      ) : null}
      {tertiary ? <div className="text-sm text-muted-foreground">{tertiary}</div> : null}
    </section>
  );
}
