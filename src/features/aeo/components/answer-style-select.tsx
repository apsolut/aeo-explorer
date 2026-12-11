"use client";

import { Info } from "lucide-react";
import { ANSWER_STYLES, type AnswerStyle } from "@/features/aeo/lib/constants";
import { Button } from "@/shared/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/components/ui/popover";

export const STYLE_LABELS: Record<AnswerStyle, string> = {
  spartan: "Spartan",
  short: "Short",
  detailed: "Detailed",
  raw: "Just the query",
};

/**
 * The answer-style choice + its transparency popover, shared by every run
 * control (single run, run-all). The popover shows the EXACT framing sent
 * before the tracked prompt — "what did we ask?" is never a mystery.
 */
export function AnswerStyleSelect({
  id,
  value,
  onChange,
  disabled = false,
}: {
  id: string;
  value: AnswerStyle;
  onChange: (style: AnswerStyle) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-center gap-1">
      <label className="sr-only" htmlFor={id}>
        Answer style for checks
      </label>
      <select
        id={id}
        data-testid={id}
        value={value}
        onChange={(e) => onChange(e.target.value as AnswerStyle)}
        disabled={disabled}
        className="h-8 rounded-md border bg-background px-2 text-xs"
      >
        {(Object.keys(ANSWER_STYLES) as AnswerStyle[]).map((s) => (
          <option key={s} value={s}>
            {STYLE_LABELS[s]}
          </option>
        ))}
      </select>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="size-8"
            aria-label="What does the answer style do?"
          >
            <Info className="size-3.5 text-muted-foreground" strokeWidth={1.75} />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 text-xs leading-relaxed">
          <p className="font-medium">How checks ask the engines</p>
          {ANSWER_STYLES[value] ? (
            <>
              <p className="mt-1.5 text-muted-foreground">
                The <span className="font-medium text-foreground">{STYLE_LABELS[value]}</span> style
                sends exactly this framing before your prompt:
              </p>
              <p className="mt-2 rounded-md border bg-muted/40 p-2 font-mono text-xs">
                {ANSWER_STYLES[value]}
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-muted-foreground">
              <span className="font-medium text-foreground">{STYLE_LABELS[value]}</span> sends no
              framing at all — your prompt goes to each engine exactly as written, and the model
              answers however it would for a real user.
            </p>
          )}
          <p className="mt-2 text-muted-foreground">
            Length is steered only by this instruction — there is no hidden output cap. Scheduled
            checks use the workspace default (Settings → AI Providers); changing that default
            changes what your trend measures.
          </p>
        </PopoverContent>
      </Popover>
    </div>
  );
}
