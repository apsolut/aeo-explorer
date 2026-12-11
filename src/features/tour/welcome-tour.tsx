"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Button } from "@/shared/components/ui/button";
import { cn } from "@/shared/lib/utils";
import { completeWelcomeTour } from "./actions";

/**
 * Welcome tour (DESIGN-SYSTEM.md §6.16). Self-contained: no dependency, no tracking.
 * - Desktop: a popover placed beside the highlighted element, on the side with room,
 *   so it never covers what it explains.
 * - Below 768px: a bottom sheet; the target is scrolled into the free area above it.
 * - Keyboard: focus is trapped in the dialog, Tab cycles, ←/→ move, Esc closes.
 * - Completion is stored server-side per user (user.tour_completed_at).
 */

type Step = {
  /** data-tour value on desktop; mobile falls back to `mobileTarget`. */
  target: string;
  mobileTarget?: string;
  title: string;
  body: string;
};

const STEPS: Step[] = [
  {
    target: "headline",
    title: "Start with the headline",
    body: "Each day we sum up the one thing that changed most in how AI talks about you. Read this first.",
  },
  {
    target: "nav-questions",
    mobileTarget: "mobile-menu",
    title: "Questions your buyers ask",
    body: "These are the questions we put to ChatGPT, Perplexity, Gemini, Claude and Grok. Each one shows your chance to win it.",
  },
  {
    target: "nav-competitors",
    mobileTarget: "mobile-menu",
    title: "Who AI recommends instead",
    body: "See every brand the engines mention next to you, and who gained or lost ground this month.",
  },
  {
    target: "nav-sources",
    mobileTarget: "mobile-menu",
    title: "Sources the engines trust",
    body: "The websites AI quotes when it answers. Getting mentioned there is how you move up.",
  },
  {
    target: "next-steps",
    title: "Your next steps",
    body: "Three concrete things to do this week, ranked by how much they can move your numbers.",
  },
];

const GAP = 14;
const POP_W = 340;

function findTarget(step: Step, mobile: boolean): HTMLElement | null {
  const names = mobile && step.mobileTarget ? [step.mobileTarget, step.target] : [step.target];
  for (const name of names) {
    const el = document.querySelector<HTMLElement>(`[data-tour="${name}"]`);
    if (el && el.getClientRects().length > 0) return el;
  }
  return null;
}

type Placement = {
  top: number;
  left: number;
  side: "right" | "left" | "bottom" | "top" | "center";
};

function place(rect: DOMRect | null, popH: number): Placement {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  if (!rect) return { top: Math.max(16, (vh - popH) / 2), left: (vw - POP_W) / 2, side: "center" };
  const clampTop = (t: number) => Math.min(Math.max(16, t), vh - popH - 16);
  const clampLeft = (l: number) => Math.min(Math.max(16, l), vw - POP_W - 16);
  if (vw - rect.right >= POP_W + GAP + 16)
    return {
      top: clampTop(rect.top + rect.height / 2 - popH / 2),
      left: rect.right + GAP,
      side: "right",
    };
  if (rect.left >= POP_W + GAP + 16)
    return {
      top: clampTop(rect.top + rect.height / 2 - popH / 2),
      left: rect.left - GAP - POP_W,
      side: "left",
    };
  if (vh - rect.bottom >= popH + GAP + 16)
    return { top: rect.bottom + GAP, left: clampLeft(rect.left), side: "bottom" };
  return { top: Math.max(16, rect.top - GAP - popH), left: clampLeft(rect.left), side: "top" };
}

export function WelcomeTour({ orgSlug, autoStart }: { orgSlug: string; autoStart: boolean }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const overview = `/app/${orgSlug}`;
  const onOverview = pathname === overview;
  const replay = params.get("tour") === "1";

  const [open, setOpen] = useState(false);
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [mobile, setMobile] = useState(false);
  const [popH, setPopH] = useState(220);
  const dialogRef = useRef<HTMLDivElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const bodyId = useId();

  // Start: automatically once on the overview, or on demand via ?tour=1 (user menu).
  useEffect(() => {
    if (!onOverview) return;
    // Automated browsers (Playwright e2e) skip the automatic start so the overlay
    // never blocks a test; ?tour=1 still opens it explicitly.
    const automated = typeof navigator !== "undefined" && navigator.webdriver;
    if (replay || (autoStart && !automated)) {
      returnFocus.current = document.activeElement as HTMLElement | null;
      setIndex(0);
      setOpen(true);
    }
  }, [onOverview, replay, autoStart]);

  const step = STEPS[index] ?? STEPS[0];

  const measure = useCallback(() => {
    if (!open || !step) return;
    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    setMobile(isMobile);
    const el = findTarget(step, isMobile);
    setRect(el ? el.getBoundingClientRect() : null);
    if (dialogRef.current) setPopH(dialogRef.current.offsetHeight);
  }, [open, step]);

  // Bring the target into view (into the free area above the sheet on mobile), then measure.
  useLayoutEffect(() => {
    if (!open || !step) return;
    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    const el = findTarget(step, isMobile);
    if (el) {
      const r = el.getBoundingClientRect();
      const sheet = isMobile ? (dialogRef.current?.offsetHeight ?? 300) + 24 : 0;
      const freeTop = 80;
      const freeBottom = window.innerHeight - sheet - 16;
      if (r.top < freeTop || r.bottom > freeBottom) {
        const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        window.scrollBy({ top: r.top - freeTop - 8, behavior: reduce ? "auto" : "smooth" });
      }
    }
    const t = window.setTimeout(measure, 350);
    measure();
    return () => window.clearTimeout(t);
  }, [open, step, measure]);

  useEffect(() => {
    if (!open) return;
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, [open, measure]);

  // Focus the dialog on open and on every step change.
  // biome-ignore lint/correctness/useExhaustiveDependencies: refocus per step
  useEffect(() => {
    if (open) dialogRef.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
  }, [open, index]);

  const close = useCallback(() => {
    setOpen(false);
    void completeWelcomeTour().catch(() => undefined);
    if (replay) router.replace(overview, { scroll: false });
    returnFocus.current?.focus?.();
  }, [replay, router, overview]);

  const next = () => (index >= STEPS.length - 1 ? close() : setIndex(index + 1));
  const back = () => setIndex(Math.max(0, index - 1));

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close();
      return;
    }
    if (e.key === "ArrowRight") next();
    if (e.key === "ArrowLeft") back();
    if (e.key === "Tab") {
      const nodes = [...(dialogRef.current?.querySelectorAll<HTMLElement>("button") ?? [])].filter(
        (n) => !n.hasAttribute("disabled"),
      );
      const first = nodes[0];
      const last = nodes[nodes.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  };

  if (!open || !step) return null;

  const pos = mobile ? null : place(rect, popH);
  const pad = 6;

  return (
    <div className="fixed inset-0 z-[60]" data-testid="welcome-tour">
      {/* Dim everything except the highlighted element (a box-shadow cut-out; no pointer capture on it). */}
      {rect ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-[14px] ring-2 ring-coral transition-all duration-200 motion-reduce:transition-none"
          style={{
            top: rect.top - pad,
            left: rect.left - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
            boxShadow: "0 0 0 9999px rgba(18,17,38,.48)",
          }}
        />
      ) : (
        <div aria-hidden="true" className="fixed inset-0 bg-[rgba(18,17,38,.48)]" />
      )}
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={bodyId}
        onKeyDown={onKeyDown}
        className={cn(
          "fixed flex flex-col gap-4 border bg-popover p-5 text-popover-foreground shadow-lg",
          mobile
            ? "inset-x-0 bottom-0 rounded-t-[24px] pb-[max(1.25rem,env(safe-area-inset-bottom))]"
            : "w-[340px] max-w-[calc(100vw-32px)] rounded-[18px] transition-[top,left] duration-200 motion-reduce:transition-none",
        )}
        style={pos ? { top: pos.top, left: pos.left } : undefined}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="rounded-full bg-coral-soft px-2.5 py-0.5 text-xs font-bold">
            Step {index + 1} of {STEPS.length}
          </span>
          <button
            type="button"
            onClick={close}
            className="rounded-full px-2 py-1 text-xs font-semibold text-muted-foreground hover:bg-muted hover:text-foreground focus-ring"
          >
            Skip tour
          </button>
        </div>
        <div>
          <h2 id={titleId} className="text-lg font-extrabold tracking-tight">
            {step.title}
          </h2>
          <p id={bodyId} className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
            {step.body}
          </p>
          {mobile &&
          step.mobileTarget &&
          findTarget(step, true)?.dataset.tour === step.mobileTarget ? (
            <p className="mt-2 text-xs text-muted-foreground">You find it in the menu, top left.</p>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <ol className="flex items-center gap-1.5" aria-label="Tour progress">
            {STEPS.map((s, i) => (
              <li
                key={s.target + s.title}
                aria-current={i === index ? "step" : undefined}
                className={cn(
                  "h-2 rounded-full transition-all motion-reduce:transition-none",
                  i === index ? "w-6 bg-primary" : i < index ? "w-2 bg-violet" : "w-2 bg-border",
                )}
              >
                <span className="sr-only">
                  Step {i + 1}
                  {i === index ? " (current)" : ""}
                </span>
              </li>
            ))}
          </ol>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={back} disabled={index === 0}>
              Back
            </Button>
            <Button size="sm" onClick={next} data-autofocus>
              {index === STEPS.length - 1 ? "Done" : "Next"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
