"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/shared/lib/utils";

type RevealState = "idle" | "pending" | "shown";

/**
 * Scroll-triggered reveal (12px rise + fade). Content is visible by default (server HTML,
 * no JS, reduced motion); only elements still below the fold after hydration are hidden
 * until they enter the viewport, so there is never a permanent opacity: 0 trap.
 */
export function Reveal({
  children,
  delay = 0,
  index,
  stagger = 60,
  className,
  as: Tag = "div",
}: {
  children: React.ReactNode;
  /** Extra delay in ms. */
  delay?: number;
  /** Position in a staggered group; adds `index * stagger` ms. */
  index?: number;
  stagger?: number;
  className?: string;
  as?: "div" | "li" | "article";
}) {
  const ref = useRef<HTMLDivElement & HTMLLIElement>(null);
  const [state, setState] = useState<RevealState>("idle");
  const totalDelay = delay + (index ?? 0) * stagger;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (typeof IntersectionObserver === "undefined") return;
    // Already on screen (or scrolled past): leave it as rendered.
    if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
    setState("pending");
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState("shown");
          io.disconnect();
        }
      },
      { threshold: 0.12 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <Tag
      ref={ref}
      data-reveal={state}
      className={cn("fg-reveal", className)}
      style={{ "--reveal-delay": `${totalDelay}ms` } as React.CSSProperties}
    >
      {children}
    </Tag>
  );
}
