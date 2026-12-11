import type * as React from "react";

import { cn } from "@/shared/lib/utils";

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .map((part) => part.charAt(0))
    .filter(Boolean)
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

/**
 * Centered testimonial: large quiet quote, small attribution row. Defaults to
 * a monochrome initials disc when no avatar slot is provided.
 */
export function PullQuote({
  quote,
  name,
  byline,
  avatar,
  className,
  ...props
}: React.ComponentProps<"figure"> & {
  quote: string;
  name: string;
  /** Role / company line shown after the name, e.g. "CTO, Fieldnote". */
  byline?: string;
  /** Optional avatar slot; falls back to an initials disc. */
  avatar?: React.ReactNode;
}) {
  return (
    <figure
      className={cn("mx-auto flex max-w-3xl flex-col items-center gap-8 text-center", className)}
      {...props}
    >
      <blockquote className="text-2xl leading-snug font-medium tracking-tight text-balance sm:text-3xl">
        &ldquo;{quote}&rdquo;
      </blockquote>
      <figcaption className="flex items-center gap-3 text-sm">
        {avatar ?? (
          <span
            aria-hidden="true"
            className="flex size-9 items-center justify-center rounded-full border bg-muted font-mono text-xs font-medium text-muted-foreground"
          >
            {initialsOf(name)}
          </span>
        )}
        <span className="text-left">
          <span className="font-medium text-foreground">{name}</span>
          {byline ? <span className="text-muted-foreground"> &middot; {byline}</span> : null}
        </span>
      </figcaption>
    </figure>
  );
}
