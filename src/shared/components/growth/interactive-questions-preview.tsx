"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { cn } from "@/shared/lib/utils";
import { ChanceDots } from "./chance-dots";
import { type Intent, IntentPill } from "./intent-pill";
import { MiniSparkline } from "./mini-sparkline";
import { PREVIEW, PREVIEW_QUESTION_ROWS } from "./preview-data";
import { Reveal } from "./reveal";

const FILTERS: ("All" | Intent)[] = ["All", "Comparison", "Research", "Buying", "Alternatives"];

/**
 * Landing "Buyer questions" preview: intent filter pills and expandable rows that show a
 * fictional sample AI answer. Fictional Northwind data.
 */
export function InteractiveQuestionsPreview({ className }: { className?: string }) {
  const [filter, setFilter] = useState<"All" | Intent>("All");
  const [open, setOpen] = useState<string | null>(null);
  const baseId = useId();

  const rows = PREVIEW_QUESTION_ROWS.map((row, i) => ({ row, i })).filter(
    ({ row }) => filter === "All" || row.intent === filter,
  );

  return (
    <div className={cn("overflow-hidden rounded-[18px] border bg-background shadow-md", className)}>
      <fieldset className="flex flex-wrap items-center gap-1.5 border-b bg-card px-4 py-3 sm:px-5">
        <legend className="sr-only">Filter questions by buyer intent</legend>
        <span aria-hidden="true" className="mr-1 text-xs font-bold text-muted-foreground">
          Intent:
        </span>
        {FILTERS.map((f) => {
          const active = f === filter;
          return (
            <button
              key={f}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(f)}
              className={cn(
                "inline-flex min-h-7 items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                active
                  ? "border-violet bg-violet text-white dark:text-[#1d1b33]"
                  : "border-border bg-background text-muted-foreground hover:border-violet/40 hover:text-foreground",
              )}
            >
              {f}
            </button>
          );
        })}
      </fieldset>
      <div
        aria-hidden="true"
        className="grid grid-cols-[1fr_auto] gap-4 border-b bg-card/60 px-4 py-3 text-xs font-bold text-muted-foreground sm:grid-cols-[1fr_7rem_8.5rem] sm:px-5"
      >
        <span>Question buyers ask</span>
        <span className="hidden sm:block">Mentioned in</span>
        <span>Chance to win</span>
      </div>
      <ul aria-live="polite">
        {rows.map(({ row, i }, pos) => {
          const isOpen = open === row.q;
          const panelId = `${baseId}-panel-${i}`;
          const btnId = `${baseId}-btn-${i}`;
          return (
            <Reveal as="li" key={row.q} index={pos} className="border-b last:border-b-0">
              <h3>
                <button
                  type="button"
                  id={btnId}
                  aria-expanded={isOpen}
                  aria-controls={panelId}
                  onClick={() => setOpen(isOpen ? null : row.q)}
                  className="grid w-full grid-cols-[1fr_auto] items-center gap-4 px-4 py-4 text-left transition-colors outline-none hover:bg-violet-soft/40 focus-visible:bg-violet-soft/40 focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 sm:grid-cols-[1fr_7rem_8.5rem] sm:px-5"
                >
                  <span className="flex min-w-0 flex-col gap-1.5">
                    <span className="text-sm font-semibold leading-snug">{row.q}</span>
                    <IntentPill intent={row.intent} className="self-start" />
                  </span>
                  <span className="hidden items-center gap-2 sm:flex">
                    <span className="text-sm font-bold tabular-nums">{row.mentioned}%</span>
                    <MiniSparkline
                      values={row.trend}
                      width={44}
                      height={20}
                      className="text-coral"
                    />
                  </span>
                  <span className="flex items-center gap-2">
                    <ChanceDots level={row.level} showLabel={false} />
                    <ChevronDown
                      aria-hidden="true"
                      className={cn(
                        "size-4 shrink-0 text-muted-foreground transition-transform duration-300 motion-reduce:transition-none",
                        isOpen && "rotate-180",
                      )}
                    />
                  </span>
                </button>
              </h3>
              <section
                id={panelId}
                aria-labelledby={btnId}
                className="fg-collapse grid"
                data-open={isOpen ? "true" : "false"}
              >
                <div className="min-h-0 overflow-hidden">
                  <div className="mx-4 mb-4 rounded-2xl bg-card p-4 sm:mx-5">
                    <p className="text-xs font-bold text-muted-foreground">
                      Sample AI answer · mentioned you in {row.mentioned}% of answers
                    </p>
                    <p className="mt-2 text-sm leading-relaxed">“{row.excerpt}”</p>
                    <p className="mt-3 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="font-semibold">
                        Mentioned {PREVIEW.brand.split(" ")[0]}:
                      </span>
                      {row.engines.map((e) => (
                        <span
                          key={e}
                          className="inline-flex min-h-6 items-center rounded-full bg-violet-soft px-2 py-0.5 text-xs font-semibold text-foreground"
                        >
                          {e}
                        </span>
                      ))}
                    </p>
                  </div>
                </div>
              </section>
            </Reveal>
          );
        })}
      </ul>
      {rows.length === 0 ? (
        <p className="px-5 py-6 text-sm text-muted-foreground">No questions with this intent.</p>
      ) : null}
    </div>
  );
}
