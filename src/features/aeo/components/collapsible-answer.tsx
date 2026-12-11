"use client";

import { useState } from "react";

/**
 * Clamp long answers behind a fade + toggle. Server parents render the
 * (highlighted) answer and pass it as children; this island holds only the
 * open/closed bit, so highlighting stays server-side and unhydrated.
 *
 * When expanded, the collapse pill floats sticky at the top-right of the text —
 * closing a 3-screen answer must not require scrolling back to its end
 * (the trap the plain <details> pattern has).
 */
export function CollapsibleAnswer({
  children,
  collapsible,
}: {
  children: React.ReactNode;
  /** False for short answers: render children bare, no toggle, no wrapper div. */
  collapsible: boolean;
}) {
  const [open, setOpen] = useState(false);
  if (!collapsible) return <>{children}</>;

  return (
    <div className="relative">
      {open ? (
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="sticky top-2 z-10 float-right rounded-full border bg-background px-2 py-0.5 text-xs font-medium text-primary shadow-sm hover:bg-muted"
        >
          Collapse
        </button>
      ) : null}
      <div className={open ? "" : "relative max-h-44 overflow-hidden"}>
        {children}
        {!open ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-card to-transparent"
          />
        ) : null}
      </div>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-1 text-xs font-medium text-primary hover:underline"
        >
          Show full answer
        </button>
      ) : null}
    </div>
  );
}
