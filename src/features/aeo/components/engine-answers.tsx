"use client";

import { Maximize2 } from "lucide-react";
import { useState } from "react";
import type { EntityTerms } from "@/features/aeo/lib/mention-context";
import { RelativeTime, StatusBadge } from "@/shared/components";
import { CopyButton } from "@/shared/components/data-display/copy-button";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Checkbox } from "@/shared/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import {
  AnswerSources,
  answerToMarkdown,
  MentionChips,
  MentionedInstead,
  statsFor,
} from "./answer-text";
import { CollapsibleAnswer } from "./collapsible-answer";
import { FormattedAnswer } from "./formatted-answer";

/**
 * The engine-answer reading room: formatted verbatim answers in the list, a
 * fullscreen reader per answer, and mark-to-compare across engines.
 *
 * Client island by necessity (selection + dialogs), but every derivation —
 * chips, mentioned-instead, formatting, highlighting — is the same pure code
 * the server surfaces use, so nothing here can disagree with the score.
 */

export interface EngineAnswer {
  model: string;
  mention: boolean;
  simulated: boolean;
  providerModel: string | null;
  providerRoute: string | null;
  latencyMs: number | null;
  text: string;
  completedAt: number | null;
}

const COMPARE_CAP = 3;

function routeLabel(a: EngineAnswer): string | null {
  if (!a.providerModel && !a.providerRoute) return null;
  const route =
    a.providerRoute === "openrouter"
      ? "via OpenRouter"
      : a.providerRoute?.startsWith("direct:")
        ? `direct · ${a.providerRoute.slice(7)}`
        : "";
  return [route, a.providerModel].filter(Boolean).join(" · ") || null;
}

function AnswerMetaBadges({
  a,
  stats,
  comps,
}: {
  a: EngineAnswer;
  stats: ReturnType<typeof statsFor>;
  comps: Array<{ entityId: string; name: string }>;
}) {
  const route = routeLabel(a);
  return (
    <>
      {route ? (
        <span
          className="font-mono text-xs text-muted-foreground"
          title="The model the provider reported running, and how the call was routed"
        >
          {route}
        </span>
      ) : null}
      <StatusBadge status={a.mention ? "success" : "muted"}>
        {a.mention ? "mentions you" : "no mention"}
      </StatusBadge>
      {a.simulated ? (
        <Badge variant="outline" className="px-1.5 py-0 text-xs">
          sample data
        </Badge>
      ) : null}
      {a.latencyMs != null ? (
        <span className="text-xs tabular-nums text-muted-foreground">
          {(a.latencyMs / 1000).toFixed(1)}s
        </span>
      ) : null}
      <MentionChips stats={stats} comps={comps} />
    </>
  );
}

/** Fullscreen reader: the formatted answer at reading width, raw on demand. */
function AnswerReader({
  answer,
  entities,
  comps,
  open,
  onOpenChange,
}: {
  answer: EngineAnswer | null;
  entities: EntityTerms[];
  comps: Array<{ entityId: string; name: string }>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [raw, setRaw] = useState(false);
  if (!answer) return null;
  const stats = statsFor(answer.text, entities);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) setRaw(false);
        onOpenChange(next);
      }}
    >
      <DialogContent className="flex h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(64rem,94vw)]">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-mono">{answer.model}</span>
            <AnswerMetaBadges a={answer} stats={stats} comps={comps} />
          </DialogTitle>
          <DialogDescription className="flex flex-wrap items-center gap-3 text-xs">
            {answer.completedAt ? (
              <RelativeTime date={new Date(answer.completedAt * 1000)} />
            ) : null}
            <button
              type="button"
              onClick={() => setRaw((v) => !v)}
              className="font-medium text-primary hover:underline"
            >
              {raw ? "Formatted view" : "Raw text"}
            </button>
            <CopyButton
              title="Copy this answer as markdown"
              value={answerToMarkdown({
                model: answer.model,
                text: answer.text,
                mention: answer.mention,
                stats,
                comps,
              })}
            />
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="mx-auto max-w-2xl">
            {!answer.mention ? (
              <div className="mb-3">
                <MentionedInstead stats={stats} comps={comps} />
              </div>
            ) : null}
            {raw ? (
              <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-foreground/90">
                {answer.text}
              </pre>
            ) : (
              <FormattedAnswer
                text={answer.text}
                entities={entities}
                className="text-[15px] leading-relaxed text-foreground/90"
              />
            )}
            <div className="mt-4 border-t pt-3">
              <AnswerSources text={answer.text} max={12} />
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Side-by-side compare of the marked answers, aligned on the same rows. */
function CompareDialog({
  answers,
  entities,
  comps,
  open,
  onOpenChange,
}: {
  answers: EngineAnswer[];
  entities: EntityTerms[];
  comps: Array<{ entityId: string; name: string }>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  if (answers.length < 2) return null;
  const cols = answers.length === 2 ? "md:grid-cols-2" : "md:grid-cols-2 xl:grid-cols-3";
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[92vh] flex-col gap-0 overflow-hidden p-0 sm:max-w-[96vw]">
        <DialogHeader className="border-b px-6 py-4">
          <DialogTitle className="text-sm">
            Compare answers — {answers.map((a) => a.model).join(" vs ")}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Same check, different engines. Highlights carry through, so scan for colour.
          </DialogDescription>
        </DialogHeader>
        <div className="flex-1 overflow-y-auto p-4">
          <div className={`grid gap-4 ${cols}`}>
            {answers.map((a) => {
              const stats = statsFor(a.text, entities);
              return (
                <div key={a.model} className="min-w-0 rounded-lg border bg-card">
                  <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 rounded-t-lg border-b bg-card px-3 py-2">
                    <span className="font-mono text-xs">{a.model}</span>
                    <AnswerMetaBadges a={a} stats={stats} comps={comps} />
                  </div>
                  <div className="px-3 py-3">
                    {!a.mention ? (
                      <div className="mb-2">
                        <MentionedInstead stats={stats} comps={comps} />
                      </div>
                    ) : null}
                    <FormattedAnswer text={a.text} entities={entities} />
                    <div className="mt-3 border-t pt-2">
                      <AnswerSources text={a.text} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function EngineAnswers({
  answers,
  ariaLabel,
  entities,
  comps,
}: {
  answers: EngineAnswer[];
  ariaLabel: string;
  entities: EntityTerms[];
  comps: Array<{ entityId: string; name: string }>;
}) {
  const [readerFor, setReaderFor] = useState<string | null>(null);
  const [marked, setMarked] = useState<string[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const canCompare = answers.length >= 2;
  const toggleMark = (model: string) => {
    setMarked((prev) => {
      if (prev.includes(model)) return prev.filter((m) => m !== model);
      // At the cap the OLDEST selection drops — rejecting the click would
      // make the third checkbox feel broken.
      const next = [...prev, model];
      return next.length > COMPARE_CAP ? next.slice(next.length - COMPARE_CAP) : next;
    });
  };

  const reader = answers.find((a) => a.model === readerFor) ?? null;
  const markedAnswers = marked
    .map((m) => answers.find((a) => a.model === m))
    .filter((a): a is EngineAnswer => !!a);

  return (
    <div>
      <ul className="divide-y text-sm" aria-label={ariaLabel}>
        {answers.map((a) => {
          const stats = statsFor(a.text, entities);
          const isMarked = marked.includes(a.model);
          return (
            <li key={`${a.model}-${a.completedAt}`} className="py-3">
              <div className="mb-1 flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs">{a.model}</span>
                <AnswerMetaBadges a={a} stats={stats} comps={comps} />
                <span className="ml-auto flex items-center gap-1.5">
                  {canCompare ? (
                    <label className="flex cursor-pointer items-center gap-1 text-xs text-muted-foreground">
                      <Checkbox
                        checked={isMarked}
                        onCheckedChange={() => toggleMark(a.model)}
                        aria-label={`Mark ${a.model} for comparison`}
                        className="size-3.5"
                      />
                      Compare
                    </label>
                  ) : null}
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    title="Read fullscreen"
                    aria-label={`Read the ${a.model} answer fullscreen`}
                    className="text-muted-foreground"
                    onClick={() => setReaderFor(a.model)}
                  >
                    <Maximize2 className="size-3.5" />
                  </Button>
                  <CopyButton
                    title="Copy this answer as markdown"
                    value={answerToMarkdown({
                      model: a.model,
                      text: a.text,
                      mention: a.mention,
                      stats,
                      comps,
                    })}
                  />
                </span>
              </div>
              {!a.mention ? (
                <div className="mb-1">
                  <MentionedInstead stats={stats} comps={comps} />
                </div>
              ) : null}
              <CollapsibleAnswer collapsible={a.text.length > 700}>
                <FormattedAnswer text={a.text} entities={entities} />
              </CollapsibleAnswer>
              {a.text ? (
                <div className="mt-1.5">
                  <AnswerSources text={a.text} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>

      {marked.length >= 1 ? (
        // Fixed to the viewport, not the card: marking happens while scrolling
        // a long answer list, and the action must never scroll out of reach.
        <div className="fixed inset-x-0 bottom-4 z-40 flex justify-center px-4">
          <div className="flex max-w-full items-center gap-3 rounded-full border bg-card/95 py-2 pr-2 pl-4 shadow-lg backdrop-blur">
            <span className="break-words text-xs text-muted-foreground">
              {marked.length} marked:{" "}
              <span className="font-mono text-foreground">{marked.join(", ")}</span>
            </span>
            <Button
              size="sm"
              variant="ghost"
              className="shrink-0 text-muted-foreground"
              onClick={() => setMarked([])}
            >
              Clear
            </Button>
            <Button
              size="sm"
              className="shrink-0 rounded-full bg-amber-600 font-semibold text-white hover:bg-amber-700"
              disabled={marked.length < 2}
              title={marked.length < 2 ? "Mark one more answer to compare" : undefined}
              onClick={() => setCompareOpen(true)}
              data-testid="compare-marked-answers"
            >
              {marked.length < 2 ? "Mark one more to compare" : `Compare ${marked.length} answers`}
            </Button>
          </div>
        </div>
      ) : null}

      <AnswerReader
        answer={reader}
        entities={entities}
        comps={comps}
        open={readerFor !== null}
        onOpenChange={(open) => {
          if (!open) setReaderFor(null);
        }}
      />
      <CompareDialog
        answers={markedAnswers}
        entities={entities}
        comps={comps}
        open={compareOpen}
        onOpenChange={setCompareOpen}
      />
    </div>
  );
}
