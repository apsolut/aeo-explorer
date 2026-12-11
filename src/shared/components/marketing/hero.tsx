import type * as React from "react";

import { cn } from "@/shared/lib/utils";

/**
 * Marketing hero: centered display heading (600 weight, tight tracking) over a
 * neutral field, with slots for an eyebrow link, subline, CTA pair, and a
 * full-width `below` slot (typically a BrowserFrame wrapping live UI).
 */
export function Hero({
  eyebrow,
  heading,
  subline,
  primaryCta,
  secondaryCta,
  below,
  className,
  children,
  ...props
}: React.ComponentProps<"section"> & {
  /** Small pill/link rendered above the heading. */
  eyebrow?: React.ReactNode;
  heading: React.ReactNode;
  subline?: React.ReactNode;
  primaryCta?: React.ReactNode;
  secondaryCta?: React.ReactNode;
  /** Full-width slot below the copy — wire a BrowserFrame demo here. */
  below?: React.ReactNode;
}) {
  return (
    <section
      className={cn("flex flex-col items-center gap-14 px-6 pt-24 pb-16 sm:pt-32", className)}
      {...props}
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col items-center gap-6 text-center">
        {eyebrow}
        <h1 className="text-5xl leading-[1.08] font-semibold tracking-tight text-balance sm:text-6xl">
          {heading}
        </h1>
        {subline ? (
          <p className="max-w-2xl text-lg leading-relaxed text-balance text-muted-foreground">
            {subline}
          </p>
        ) : null}
        {primaryCta || secondaryCta ? (
          <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
            {primaryCta}
            {secondaryCta}
          </div>
        ) : null}
      </div>
      {below ? <div className="w-full max-w-5xl">{below}</div> : null}
      {children}
    </section>
  );
}
