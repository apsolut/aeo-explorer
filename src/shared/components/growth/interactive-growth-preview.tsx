"use client";

import { Check, Loader2, Play } from "lucide-react";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { ChanceDots } from "./chance-dots";
import { Delta } from "./delta";
import { IntentPill } from "./intent-pill";
import {
  PREVIEW,
  PREVIEW_BY_ENGINE,
  type PreviewBrandBar,
  type PreviewEngine,
  SWEEP_ORDER,
} from "./preview-data";

type Tab = "All" | PreviewEngine;
const TABS: Tab[] = ["All", "ChatGPT", "Perplexity", "Claude", "Gemini", "Grok"];

const DISPATCH_MS = 450;
const SWEEP_STEP_MS = 460;
const SWEEP_SETTLE_MS = 900;
const AUTO_SWEEP_DELAY_MS = 1200;
const COUNT_MS = 500;

const useIsoLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

function prefersReducedMotion() {
  return (
    typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** Count from 0 to `target` over ~500ms (ease-out cubic) on mount; final value without JS/motion. */
function useCountUp(target: number) {
  const [value, setValue] = useState(target);
  const frame = useRef<number | null>(null);
  const from = useRef(0);
  const first = useRef(true);

  useIsoLayoutEffect(() => {
    if (prefersReducedMotion()) {
      setValue(target);
      from.current = target;
      return;
    }
    const start = first.current ? 0 : from.current;
    first.current = false;
    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / COUNT_MS);
      const eased = 1 - (1 - p) ** 3;
      const v = Math.round(start + (target - start) * eased);
      setValue(v);
      if (p < 1) frame.current = requestAnimationFrame(tick);
      else from.current = target;
    };
    frame.current = requestAnimationFrame(tick);
    return () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      from.current = target;
    };
  }, [target]);

  return value;
}

/** Sparkline that redraws its stroke (stroke-dashoffset) whenever `drawKey` changes. */
function DrawSparkline({ values, drawKey }: { values: number[]; drawKey: string | number }) {
  const width = 240;
  const height = 48;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const step = width / (values.length - 1);
  const coords = values.map(
    (v, i) => [i * step, height - 3 - ((v - min) / span) * (height - 6)] as const,
  );
  const line = coords
    .map(([x, y], i) => `${i === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L${width} ${height} L0 ${height} Z`;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width={width}
      height={height}
      className="mt-3 w-full shrink-0 overflow-visible text-coral"
      aria-hidden="true"
    >
      <path key={`a-${drawKey}`} d={area} fill="currentColor" className="fg-spark-area" />
      <path
        key={`l-${drawKey}`}
        d={line}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        className="fg-spark-draw"
      />
    </svg>
  );
}

type TimerRef = { current: ReturnType<typeof setTimeout>[] };
function clearSweepTimers(timers: TimerRef) {
  for (const t of timers.current) clearTimeout(t);
  timers.current = [];
}

type SweepPhase = "idle" | "queued" | "checking" | "done";

/** Sample buyer questions cycled through on every "Run check" (fictional Northwind prompts). */
const RUN_QUESTIONS = [
  ...PREVIEW.questions.map((q) => q.q),
  "Which BI platform integrates best with Snowflake?",
] as const;

type RunStage = "idle" | "dispatch" | "scan";

/**
 * Landing hero preview, interactive: engine tabs switch the visibility %, share-of-voice bars
 * and sparkline; a "Run check" button (and one gentle auto sweep after mount) scans the five
 * engines left to right. Fictional Northwind data. Server-rendered in its final state, so it
 * looks complete without JavaScript.
 */
export function InteractiveGrowthPreview({ className }: { className?: string }) {
  const [tab, setTab] = useState<Tab>("All");
  const [sweepStep, setSweepStep] = useState<number | null>(null); // null = not sweeping
  const [stage, setStage] = useState<RunStage>("idle");
  const [questionIdx, setQuestionIdx] = useState(0);
  const [runId, setRunId] = useState(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const tabsId = useId();

  const runSweep = useCallback((advanceQuestion: boolean) => {
    clearSweepTimers(timers);
    if (advanceQuestion) setQuestionIdx((i) => (i + 1) % RUN_QUESTIONS.length);
    if (prefersReducedMotion()) return;
    setTab("All");
    // 1. Dispatch: the question is sent to the five engines (~450ms).
    setStage("dispatch");
    setSweepStep(-1); // every engine "Queued"
    setRunId((n) => n + 1);
    // 2. Engine scan sweep, left to right.
    timers.current.push(
      setTimeout(() => {
        setStage("scan");
        setSweepStep(0);
      }, DISPATCH_MS),
    );
    SWEEP_ORDER.forEach((_, i) => {
      timers.current.push(
        setTimeout(() => setSweepStep(i + 1), DISPATCH_MS + (i + 1) * SWEEP_STEP_MS),
      );
    });
    // 3. Settle back on the score bars & sparkline.
    timers.current.push(
      setTimeout(
        () => {
          setSweepStep(null);
          setStage("idle");
        },
        DISPATCH_MS + SWEEP_ORDER.length * SWEEP_STEP_MS + SWEEP_SETTLE_MS,
      ),
    );
  }, []);
  const runFromButton = useCallback(() => runSweep(true), [runSweep]);

  useEffect(() => {
    if (prefersReducedMotion()) return;
    const t = setTimeout(() => runSweep(false), AUTO_SWEEP_DELAY_MS);
    timers.current.push(t);
    return () => clearSweepTimers(timers);
  }, [runSweep]);

  const sweeping = sweepStep !== null;
  const view = tab === "All" ? null : PREVIEW_BY_ENGINE[tab];
  const kpi = view ? view.visibility : PREVIEW.share;
  const delta = view ? view.delta : PREVIEW.shareDelta;
  const trend = view ? view.trend : PREVIEW.shareTrend;
  const counted = useCountUp(kpi);

  const engineValue = (name: string) => PREVIEW.engines.find((e) => e.name === name)?.value ?? 0;

  const bars: (PreviewBrandBar & { engine?: PreviewEngine })[] = view
    ? view.rivals
    : SWEEP_ORDER.map((name) => ({ name, value: engineValue(name), engine: name }));

  const phaseFor = (engine: PreviewEngine | undefined): SweepPhase => {
    if (!sweeping || !engine || view) return "idle";
    const idx = SWEEP_ORDER.indexOf(engine);
    if (idx < (sweepStep ?? 0)) return "done";
    if (idx === sweepStep) return "checking";
    return "queued";
  };

  return (
    <div className={cn("relative", className)}>
      <div className="rounded-[24px] border bg-background/80 p-3 shadow-lg backdrop-blur sm:p-4">
        {/* Header: fictional brand status + Run check */}
        <div className="mb-3 flex flex-wrap items-center gap-3 rounded-[18px] bg-card px-4 py-3 shadow-xs fg-headline">
          <span
            aria-hidden="true"
            className="flex size-9 shrink-0 items-center justify-center rounded-full bg-coral text-sm font-extrabold text-white"
          >
            1
          </span>
          <p className="min-w-0 flex-1 basis-48 text-sm font-semibold leading-snug">
            You are now the most recommended BI tool in AI answers.
          </p>
          <button
            type="button"
            onClick={runFromButton}
            disabled={sweeping}
            className="group inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full bg-good px-3 py-1 text-xs font-semibold text-white shadow-xs hover:bg-good/90 dark:text-[#0b1f18] transition-all outline-none hover:-translate-y-px hover:shadow-md focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-80 motion-reduce:hover:translate-y-0"
          >
            {sweeping ? (
              <Loader2
                aria-hidden="true"
                className="size-3.5 animate-spin motion-reduce:animate-none"
              />
            ) : (
              <Play
                aria-hidden="true"
                className="size-3.5 transition-transform group-hover:scale-110"
              />
            )}
            {sweeping ? "Checking…" : "Run check"}
          </button>
        </div>

        {/* Question strip: fixed height in every state, so the card never jumps. */}
        <div
          className={cn(
            "relative mb-3 flex h-[4.75rem] items-center gap-3 overflow-hidden rounded-[18px] border bg-card px-4 shadow-xs transition-colors sm:h-14",
            stage === "dispatch" ? "border-good/60 fg-question-dispatch" : "border-border",
          )}
          data-testid="hero-question-strip"
          data-stage={stage}
        >
          <span
            aria-hidden="true"
            className={cn(
              "size-2 shrink-0 rounded-full",
              stage === "idle" ? "bg-violet/50" : "bg-good fg-engine-dot",
            )}
          />
          <p className="grid min-w-0 flex-1 text-[13px] leading-snug sm:text-sm [&>*]:col-start-1 [&>*]:row-start-1">
            <span
              className={cn(
                "min-w-0 transition-opacity duration-200 motion-reduce:transition-none",
                stage === "idle" ? "opacity-100" : "opacity-0",
              )}
              aria-hidden={stage !== "idle"}
            >
              <span className="text-muted-foreground">Asking {SWEEP_ORDER.length} engines: </span>
              <span className="font-semibold">&ldquo;{RUN_QUESTIONS[questionIdx]}&rdquo;</span>
            </span>
            <span
              className={cn(
                "min-w-0 transition-opacity duration-200 motion-reduce:transition-none",
                stage === "idle" ? "opacity-0" : "opacity-100",
              )}
              aria-hidden={stage === "idle"}
            >
              <span className="font-semibold text-good">
                {stage === "dispatch"
                  ? `Sending question to ${SWEEP_ORDER.length} engines…`
                  : `Reading answers from ${SWEEP_ORDER.length} engines…`}
              </span>{" "}
              <span className="text-muted-foreground">
                &ldquo;{RUN_QUESTIONS[questionIdx]}&rdquo;
              </span>
            </span>
          </p>
          {stage === "dispatch" ? (
            <span
              aria-hidden="true"
              className="fg-question-flow absolute inset-x-0 bottom-0 h-0.5"
            />
          ) : null}
        </div>
        <p className="sr-only" aria-live="polite">
          {stage === "dispatch"
            ? `Sending question to ${SWEEP_ORDER.length} engines: ${RUN_QUESTIONS[questionIdx]}`
            : stage === "scan"
              ? `Scanning ${SWEEP_ORDER[Math.min(Math.max(sweepStep ?? 0, 0), SWEEP_ORDER.length - 1)]}`
              : `Tracking: ${RUN_QUESTIONS[questionIdx]}`}
        </p>

        {/* Engine tabs */}
        <div
          role="tablist"
          aria-label="Show preview by AI engine"
          className="mb-3 flex flex-wrap gap-1.5"
        >
          {TABS.map((t) => {
            const active = t === tab;
            return (
              <button
                key={t}
                type="button"
                role="tab"
                id={`${tabsId}-${t}`}
                aria-selected={active}
                aria-controls={`${tabsId}-panel`}
                onClick={() => {
                  if (sweeping) {
                    clearSweepTimers(timers);
                    setSweepStep(null);
                    setStage("idle");
                  }
                  setTab(t);
                }}
                className={cn(
                  "inline-flex min-h-8 items-center rounded-full border px-3 py-1 text-xs font-semibold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                  active
                    ? "border-violet bg-violet text-white dark:text-[#1d1b33]"
                    : "border-border bg-card text-muted-foreground hover:border-violet/40 hover:text-foreground",
                )}
              >
                {t}
              </button>
            );
          })}
        </div>

        <div
          role="tabpanel"
          id={`${tabsId}-panel`}
          aria-labelledby={`${tabsId}-${tab}`}
          className="grid gap-3 md:grid-cols-[1.1fr_1fr]"
        >
          {/* Visibility / share of voice */}
          <div className="rounded-[18px] border bg-card p-4 text-card-foreground shadow-xs sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-muted-foreground">
                  {view ? `Answers on ${tab} mentioning you` : "Share of voice in AI answers"}
                </p>
                <p className="mt-1 text-4xl font-extrabold tracking-tight tabular-nums">
                  <span aria-hidden="true">{counted}%</span>
                  <span className="sr-only">{kpi}%</span>
                </p>
              </div>
              <Delta value={delta} />
            </div>
            <DrawSparkline values={trend} drawKey={`${tab}-${runId}`} />
            <p className="mt-2 text-xs text-muted-foreground">{PREVIEW.brand} · last 30 days</p>
          </div>

          {/* Bars */}
          <div className="rounded-[18px] border bg-card p-4 text-card-foreground shadow-xs sm:p-5">
            <p className="text-xs font-semibold text-muted-foreground">
              {view ? `Share of voice on ${tab}` : "Mentioned by each AI engine"}
            </p>
            <ul className="mt-3 space-y-2" aria-live="off">
              {bars.map((b) => {
                const phase = phaseFor(b.engine);
                return (
                  <li
                    key={b.name}
                    className={cn(
                      "-mx-1 flex flex-col gap-1.5 rounded-md px-1 py-0.5 text-sm transition-colors",
                      phase === "checking" && "bg-violet-soft/60",
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          "min-w-0 font-medium leading-tight",
                          b.you && "font-bold text-coral",
                        )}
                      >
                        {b.name}
                      </span>
                      <span className="grid shrink-0 justify-items-end text-right text-xs font-semibold tabular-nums [&>*]:col-start-1 [&>*]:row-start-1">
                        {/* Invisible sizer keeps the column width stable across sweep states (no layout shift). */}
                        <span
                          aria-hidden="true"
                          className="invisible inline-flex items-center gap-0.5 px-1.5"
                        >
                          Reading answer…
                        </span>
                        {phase === "checking" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-violet-soft px-1.5 text-violet">
                            Reading answer…
                          </span>
                        ) : phase === "done" ? (
                          <span className="fg-pop inline-flex items-center gap-0.5 rounded-full bg-good-soft px-1.5 text-good">
                            Mentioned <Check aria-hidden="true" className="size-3" />
                          </span>
                        ) : phase === "queued" ? (
                          <span className="text-muted-foreground">Queued</span>
                        ) : (
                          <span>{b.value}%</span>
                        )}
                      </span>
                    </span>
                    <span className="relative block h-2 overflow-hidden rounded-full bg-violet/12">
                      <span
                        className={cn(
                          "block h-2 rounded-full transition-[width,opacity] duration-500 ease-out motion-reduce:transition-none",
                          b.you || !view ? "bg-violet" : "bg-violet/45",
                          phase === "queued" && "opacity-40",
                        )}
                        style={{ width: `${b.value}%` }}
                      />
                      {phase === "checking" ? (
                        <span
                          aria-hidden="true"
                          className="fg-shimmer absolute inset-0 rounded-full"
                        />
                      ) : null}
                    </span>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground" aria-live="polite">
              {sweeping
                ? stage === "dispatch"
                  ? `Sending question to ${SWEEP_ORDER.length} engines…`
                  : `Scanning ${SWEEP_ORDER[Math.min(Math.max(sweepStep ?? 0, 0), SWEEP_ORDER.length - 1)]}…`
                : "Fictional example data"}
            </p>
          </div>
        </div>

        {/* Chance card (static content) */}
        <div className="mt-3 rounded-[18px] border bg-card p-4 text-card-foreground shadow-xs sm:p-5">
          <p className="text-xs font-semibold text-muted-foreground">Chance to win each question</p>
          <ul className="mt-3 space-y-3">
            {PREVIEW.questions.map((q) => (
              <li key={q.q} className="flex flex-col gap-1.5">
                <span className="text-sm font-medium leading-snug">{q.q}</span>
                <span className="flex flex-wrap items-center gap-2">
                  <IntentPill intent={q.intent} />
                  <ChanceDots level={q.level} />
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
