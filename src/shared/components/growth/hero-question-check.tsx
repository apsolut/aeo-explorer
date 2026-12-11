"use client";

import { Loader2, Play, Search } from "lucide-react";
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/shared/lib/utils";
import {
  HERO_BRAND,
  HERO_ENGINE_MONOGRAMS,
  HERO_ENGINES,
  HERO_QUESTIONS,
  type HeroQuestion,
  heroResultLabel,
  heroSummary,
} from "./hero-check-data";

type EngineState = "idle" | "queued" | "reading" | "done";
type FanPath = { d: string; x: number };

const IDLE_STATES: EngineState[] = HERO_ENGINES.map(() => "idle");
const QUEUE_STEP_MS = 140;
const AFTER_QUEUE_MS = 520;
const READ_STEP_MS = 90;
const BEFORE_RESULTS_MS = 420;
const RESULT_STEP_MS = 330;
const AUTOPLAY_DELAY_MS = 700;

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Bold the fictional brand name inside a quoted answer snippet. */
function Snippet({ text }: { text: string }) {
  const parts = text.split(new RegExp(`(${HERO_BRAND}(?: BI)?)`, "g"));
  return (
    <>
      {parts.map((part, i) =>
        part.startsWith(HERO_BRAND) ? (
          // biome-ignore lint/suspicious/noArrayIndexKey: static split of a constant string
          <b key={i} className="font-bold text-primary">
            {part}
          </b>
        ) : (
          // biome-ignore lint/suspicious/noArrayIndexKey: static split of a constant string
          <Fragment key={i}>{part}</Fragment>
        ),
      )}
    </>
  );
}

function cardTone(state: EngineState, win: boolean) {
  if (state === "queued" || state === "reading") {
    return "border-violet shadow-[0_0_0_3px_var(--violet-soft)]";
  }
  if (state === "done" && win) {
    return "-translate-y-0.5 border-good shadow-[0_0_0_3px_var(--good-soft)]";
  }
  return "border-border";
}

function pillTone(state: EngineState, win: boolean) {
  if (state === "queued" || state === "reading") return "bg-violet-soft text-accent-foreground";
  if (state === "done" && win) return "bg-good-soft text-good";
  return "bg-muted text-muted-foreground";
}

/**
 * Landing hero "Live Question Bar": one buyer question fans out to five engine cards
 * (Sending → Reading → verdict). Every region has a fixed height so replays never move the page.
 * Plays once on load; under prefers-reduced-motion it shows the final answers with no motion.
 */
export function HeroQuestionCheck({ className }: { className?: string }) {
  const [activeKey, setActiveKey] = useState<HeroQuestion["key"]>(HERO_QUESTIONS[0].key);
  const [states, setStates] = useState<EngineState[]>(IDLE_STATES);
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [paths, setPaths] = useState<FanPath[]>([]);
  const [fanSize, setFanSize] = useState({ w: 0, h: 0 });
  const [reduced, setReduced] = useState(false);

  const token = useRef(0);
  const timers = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const fanRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLLIElement | null)[]>([]);

  const active = HERO_QUESTIONS.find((q) => q.key === activeKey) ?? HERO_QUESTIONS[0];

  const sleep = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        const t = setTimeout(() => {
          timers.current.delete(t);
          resolve();
        }, ms);
        timers.current.add(t);
      }),
    [],
  );

  const setEngine = useCallback((i: number, s: EngineState) => {
    setStates((prev) => prev.map((v, idx) => (idx === i ? s : v)));
  }, []);

  const runCheck = useCallback(
    async (q: HeroQuestion) => {
      const id = ++token.current;
      const alive = () => id === token.current;
      setStates(IDLE_STATES);
      if (prefersReducedMotion()) {
        setStates(HERO_ENGINES.map(() => "done"));
        setStatus(heroSummary(q));
        setBusy(false);
        return;
      }
      setBusy(true);
      setStatus(`Sending question to ${HERO_ENGINES.length} engines…`);
      for (let i = 0; i < HERO_ENGINES.length; i++) {
        await sleep(QUEUE_STEP_MS);
        if (!alive()) return;
        setEngine(i, "queued");
      }
      await sleep(AFTER_QUEUE_MS);
      if (!alive()) return;
      setStatus("Reading answers…");
      for (let i = 0; i < HERO_ENGINES.length; i++) {
        setEngine(i, "reading");
        await sleep(READ_STEP_MS);
        if (!alive()) return;
      }
      await sleep(BEFORE_RESULTS_MS);
      for (let i = 0; i < HERO_ENGINES.length; i++) {
        if (!alive()) return;
        setEngine(i, "done");
        await sleep(RESULT_STEP_MS);
      }
      if (!alive()) return;
      setStatus(heroSummary(q));
      setBusy(false);
    },
    [sleep, setEngine],
  );

  // Play one check on load; show final answers immediately under reduced motion.
  useEffect(() => {
    const reduce = prefersReducedMotion();
    setReduced(reduce);
    const first = HERO_QUESTIONS[0];
    let start: ReturnType<typeof setTimeout> | undefined;
    if (reduce) {
      void runCheck(first);
    } else {
      start = setTimeout(() => void runCheck(first), AUTOPLAY_DELAY_MS);
    }
    const pending = timers.current;
    return () => {
      if (start) clearTimeout(start);
      token.current++;
      for (const t of pending) clearTimeout(t);
      pending.clear();
    };
  }, [runCheck]);

  // Dotted fan-out lines: question bar (top centre) to the top centre of each engine card.
  useIsoLayoutEffect(() => {
    const fan = fanRef.current;
    if (!fan) return;
    const measure = () => {
      const fr = fan.getBoundingClientRect();
      if (fr.width === 0 || fr.height === 0) {
        setPaths([]);
        return;
      }
      const sx = fr.width / 2;
      const next: FanPath[] = [];
      cardRefs.current.forEach((card, i) => {
        if (!card) return;
        const r = card.getBoundingClientRect();
        const ex = r.left + r.width / 2 - fr.left;
        const h = fr.height;
        next[i] = { x: ex, d: `M${sx} 0 C${sx} ${h * 0.6} ${ex} ${h * 0.4} ${ex} ${h}` };
      });
      setFanSize({ w: fr.width, h: fr.height });
      setPaths(next);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(fan);
    return () => ro.disconnect();
  }, []);

  const choose = (q: HeroQuestion) => {
    setActiveKey(q.key);
    void runCheck(q);
  };

  const showDone = states.every((s) => s === "done");

  return (
    <div className={cn("mx-auto w-full max-w-[1040px]", className)}>
      <section
        aria-label="Question check"
        className="rounded-[18px] border bg-card p-3.5 text-left shadow-md"
      >
        <div className="flex flex-wrap items-center gap-3.5 rounded-2xl border bg-background py-2.5 pr-2.5 pl-4 sm:flex-nowrap sm:pl-[18px]">
          <Search aria-hidden="true" className="size-5 shrink-0 text-violet" />
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="text-xs font-bold tracking-[0.01em] text-muted-foreground">
              Buyer question · tracking {HERO_BRAND} BI
            </span>
            <span className="min-h-[2.6em] text-base leading-[1.3] font-bold tracking-[-0.01em] sm:min-h-[1.3em] sm:text-lg">
              {active.text}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (!busy) void runCheck(active);
            }}
            aria-busy={busy}
            aria-disabled={busy}
            className={cn(
              "inline-flex h-[42px] w-full min-w-[8.5rem] shrink-0 items-center justify-center gap-2 rounded-full bg-good px-[18px] text-sm font-bold whitespace-nowrap text-primary-foreground shadow-[0_6px_14px_-6px_color-mix(in_oklch,var(--good)_60%,transparent)] transition-[transform,opacity] duration-200 outline-none hover:-translate-y-px focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-auto motion-reduce:transition-none motion-reduce:hover:translate-y-0",
              busy && "pointer-events-none opacity-80",
            )}
          >
            {busy ? (
              <Loader2
                aria-hidden="true"
                className="size-3.5 animate-spin motion-reduce:animate-none"
              />
            ) : (
              <Play aria-hidden="true" className="size-3.5 fill-current" />
            )}
            {busy ? "Checking…" : "Run check"}
          </button>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-2.5 gap-y-2 px-1">
          <span className="text-xs font-bold tracking-[0.01em] text-muted-foreground">
            Try a sample
          </span>
          <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
            <legend className="sr-only">Sample questions</legend>
            {HERO_QUESTIONS.map((q) => {
              const on = q.key === activeKey;
              return (
                <button
                  key={q.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => choose(q)}
                  className={cn(
                    "inline-flex h-[34px] items-center rounded-full border px-3.5 text-sm font-semibold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50 motion-reduce:transition-none",
                    on
                      ? "border-violet bg-violet text-primary-foreground"
                      : "border-border bg-card text-foreground hover:border-violet",
                  )}
                >
                  {q.chip}
                </button>
              );
            })}
          </fieldset>
          <p
            role="status"
            aria-live="polite"
            className={cn(
              "min-h-5 min-w-0 basis-full text-sm leading-5 font-bold lg:flex-1 lg:basis-0 lg:text-right",
              showDone ? "text-good" : "text-accent-foreground",
            )}
          >
            {status}
          </p>
        </div>
      </section>

      <div ref={fanRef} aria-hidden="true" className="relative hidden h-8 xl:h-10 lg:block">
        {fanSize.w > 0 ? (
          <svg
            width={fanSize.w}
            height={fanSize.h}
            viewBox={`0 0 ${fanSize.w} ${fanSize.h}`}
            className="pointer-events-none absolute inset-0 overflow-visible"
          >
            <title>Question fan-out lines</title>
            {paths.map((p, i) => (
              <Fragment key={HERO_ENGINES[i]}>
                <path
                  d={p.d}
                  fill="none"
                  strokeWidth={1.5}
                  strokeDasharray="3 4"
                  className="stroke-input"
                />
                {!reduced && states[i] !== "idle" ? (
                  <path
                    d={p.d}
                    pathLength={1}
                    fill="none"
                    strokeWidth={3}
                    strokeLinecap="round"
                    className="fg-fan-pulse stroke-good"
                  />
                ) : null}
              </Fragment>
            ))}
          </svg>
        ) : null}
      </div>

      <ul
        aria-label="AI engine results"
        className="mt-3.5 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:mt-0 lg:grid-cols-5"
      >
        {HERO_ENGINES.map((name, i) => {
          const state = states[i] ?? "idle";
          const result = active.results[i];
          if (!result) return null;
          const win = result.win;
          return (
            <li
              key={name}
              ref={(el) => {
                cardRefs.current[i] = el;
              }}
              data-state={state}
              className={cn(
                "relative flex min-h-0 flex-col gap-2.5 overflow-hidden rounded-2xl border bg-card p-3.5 text-left transition-[border-color,box-shadow,transform] duration-300 motion-reduce:transition-none lg:min-h-[150px]",
                cardTone(state, win),
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-0 left-0 h-[3px] bg-violet",
                  state === "reading"
                    ? "w-full transition-[width] duration-[900ms] ease-linear"
                    : "w-0",
                )}
              />
              <div className="flex items-center gap-2.5 text-[15px] font-bold">
                <span
                  aria-hidden="true"
                  className="inline-grid size-[30px] shrink-0 place-items-center rounded-full border bg-muted text-[13px] font-extrabold tracking-[-0.02em]"
                >
                  {HERO_ENGINE_MONOGRAMS[i]}
                </span>
                <span>{name}</span>
              </div>
              <span
                className={cn(
                  "inline-flex self-start rounded-full px-2.5 py-[3px] text-sm font-bold transition-colors duration-200 motion-reduce:transition-none",
                  pillTone(state, win),
                  (state === "queued" || state === "reading") && "fg-dots",
                )}
              >
                {state === "idle"
                  ? "Ready"
                  : state === "queued"
                    ? "Sending"
                    : state === "reading"
                      ? "Reading"
                      : heroResultLabel(result)}
              </span>
              <p className="min-h-[2.9em] text-[13px] leading-[1.45] text-muted-foreground lg:min-h-[4.35em]">
                {state === "done" ? (
                  <span key={`${active.key}-${name}`} className="fg-answer-in block">
                    <Snippet text={result.snippet} />
                  </span>
                ) : null}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
