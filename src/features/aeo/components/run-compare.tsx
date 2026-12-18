"use client";

import { ArrowLeftRight } from "lucide-react";
import { type ReactNode, useMemo, useState } from "react";
import { FormattedAnswer } from "@/features/aeo/components/answer-markdown";
import { entityLabel } from "@/features/aeo/components/answer-text";
import { looksLikeMarkdown, stripMarkdownForPreview } from "@/features/aeo/lib/answer-markdown";
import { type DiffSegment, diffUrls, diffWords } from "@/features/aeo/lib/answer-diff";
import { hostOf } from "@/features/aeo/lib/citation-urls";
import { type EntityTerms, mentionStats } from "@/features/aeo/lib/mention-context";
import { Badge } from "@/shared/components/ui/badge";
import { StatusBadge } from "@/shared/components";
import { engineName } from "@/features/aeo/lib/engine-names";
import { engineOutcome, isScoredAnswer, outcomeLabel } from "@/features/aeo/lib/engine-outcome";

export interface CompareAnswer {
  model: string;
  mention: boolean;
  simulated: boolean;
  providerModel: string | null;
  providerRoute: string | null;
  latencyMs: number | null;
  text: string;
  completedAt: number | null;
}

export interface CompareRun {
  id: string;
  completedAt: number | null;
  avgVisibility: number | null;
}

function AnswerPlain({ text, entities }: { text: string; entities: EntityTerms[] }) {
  if (!text) {
    return (
      <p className="break-words text-[13px] leading-snug text-foreground/90">(empty answer)</p>
    );
  }
  // Markdown answers (tables, lists, bold…) render formatted, with brand
  // highlights; plain prose keeps its quoted verbatim look.
  if (looksLikeMarkdown(text)) {
    return (
      <FormattedAnswer
        text={text}
        entities={entities}
        className="text-[13px] leading-snug text-foreground/90"
      />
    );
  }
  return <p className="break-words text-[13px] leading-snug text-foreground/90">{`“${text}”`}</p>;
}

/**
 * The word diff splits on whitespace, so newlines are gone and markdown can't
 * be re-rendered as blocks. Strip the markers per word instead, so the diff
 * reads as text rather than `|---|` / `**` noise. Words that were only a
 * marker disappear.
 */
function cleanDiffSegments(segments: DiffSegment[]): DiffSegment[] {
  return segments
    .map((seg) => ({
      ...seg,
      // Separator rows / pipes glued to neighbouring words by the whitespace split.
      text: /^[|\s:-]*$/.test(seg.text)
        ? ""
        : stripMarkdownForPreview(seg.text.replace(/\|/g, " ")),
    }))
    .filter((seg) => seg.text.length > 0);
}

function DiffSpan({ seg }: { seg: DiffSegment }) {
  if (seg.kind === "added") {
    return <ins className="bg-good/15 no-underline">{seg.text}</ins>;
  }
  if (seg.kind === "removed") {
    return <del className="bg-bad/15 line-through">{seg.text}</del>;
  }
  return <span>{seg.text}</span>;
}

/** One space between segments — the diff stores words, not the gap between them. */
function AnswerDiff({ segments }: { segments: DiffSegment[] }) {
  const visible = segments.filter((seg) => seg.text.length > 0);
  if (visible.length === 0) {
    return (
      <p className="break-words text-[13px] leading-snug text-foreground/90">(empty answer)</p>
    );
  }

  let cursor = 0;
  // Built as one child array so JSX newlines don't become spaces inside the quotes.
  const children: ReactNode[] = ["“"];
  for (const [index, seg] of visible.entries()) {
    const key = `${seg.kind}:${cursor}`;
    cursor += seg.text.length + 1;
    children.push(
      <span key={key}>
        {index > 0 ? " " : null}
        <DiffSpan seg={seg} />
      </span>,
    );
  }
  children.push("”");

  return <p className="break-words text-[13px] leading-snug text-foreground/90">{children}</p>;
}

function SourceChanges({ a, b }: { a: string; b: string }) {
  const { added, removed } = diffUrls(a, b);
  if (added.length === 0 && removed.length === 0) return null;

  return (
    <p className="col-span-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
      <span>Sources</span>
      {added.map((url) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          title={url}
          className="rounded-sm bg-good/15 px-1 text-foreground/75 hover:underline"
        >
          + {hostOf(url) || url}
        </a>
      ))}
      {removed.map((url) => (
        <a
          key={url}
          href={url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          title={url}
          className="rounded-sm bg-bad/15 px-1 text-foreground/75 hover:underline"
        >
          − {hostOf(url) || url}
        </a>
      ))}
    </p>
  );
}

/**
 * Which tracked brands entered or left this engine's answer between the two
 * runs. The mention flip badge only speaks about the owned brand; a rival
 * appearing where you used to stand alone is the same size of event.
 */
function BrandChanges({
  a,
  b,
  entities,
  comps,
}: {
  a: string;
  b: string;
  entities: EntityTerms[];
  comps: Array<{ entityId: string; name: string }>;
}) {
  if (entities.length === 0) return null;
  const before = new Set(mentionStats(a, entities).map((s) => s.entityId));
  const now = new Set(mentionStats(b, entities).map((s) => s.entityId));
  const gained = [...now].filter((id) => !before.has(id));
  const lost = [...before].filter((id) => !now.has(id));
  if (gained.length === 0 && lost.length === 0) return null;

  return (
    <p className="col-span-3 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
      <span>Brands</span>
      {gained.map((id) => (
        <span key={`+${id}`} className="rounded-sm bg-good/15 px-1 text-foreground/75">
          + {entityLabel(id, comps)}
        </span>
      ))}
      {lost.map((id) => (
        <span key={`-${id}`} className="rounded-sm bg-bad/15 px-1 text-foreground/75">
          − {entityLabel(id, comps)}
        </span>
      ))}
    </p>
  );
}

function runLabel(r: CompareRun): string {
  const when = r.completedAt
    ? new Date(r.completedAt * 1000).toLocaleString("en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
    : "unknown time";
  return `${when} · ${r.avgVisibility != null ? `${r.avgVisibility}%` : "—"}`;
}

/**
 * Side-by-side comparison of two runs of the same query, engines aligned
 * row-by-row: "what changed between Tuesday and today?" is a read, not a
 * memory exercise. Selecting the same run twice degenerates into a clean
 * per-engine reading view. Pure client presentation — the data is the same
 * runAnswers map the expandable history uses.
 */
export function RunCompare({
  runs,
  runAnswers,
  entities = [],
  comps = [],
}: {
  runs: CompareRun[];
  runAnswers: Record<string, CompareAnswer[]>;
  /** Tracked-brand terms; omitted = no brand-change chips, everything else unchanged. */
  entities?: EntityTerms[];
  comps?: Array<{ entityId: string; name: string }>;
}) {
  // Only runs whose answers are in the fetched window are comparable.
  const comparable = useMemo(
    () => runs.filter((r) => (runAnswers[r.id] ?? []).length > 0),
    [runs, runAnswers],
  );
  const [aId, setAId] = useState<string | null>(null);
  const [bId, setBId] = useState<string | null>(null);
  const [highlight, setHighlight] = useState(false);

  if (comparable.length < 2) {
    return (
      <p className="text-sm text-muted-foreground">
        Run this prompt at least twice in the selected window to compare answers over time.
      </p>
    );
  }

  const a = comparable.find((r) => r.id === aId) ?? comparable[1] ?? comparable[0];
  const b = comparable.find((r) => r.id === bId) ?? comparable[0];
  const aAnswers = runAnswers[a?.id ?? ""] ?? [];
  const bAnswers = runAnswers[b?.id ?? ""] ?? [];

  const engines = Array.from(
    new Set([...aAnswers.map((x) => x.model), ...bAnswers.map((x) => x.model)]),
  ).sort();

  const byModel = (answers: CompareAnswer[], model: string) =>
    answers.find((x) => x.model === model);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <label className="sr-only" htmlFor="compare-a">
          Earlier run
        </label>
        <select
          id="compare-a"
          data-testid="compare-run-a"
          value={a?.id}
          onChange={(e) => setAId(e.target.value)}
          className="h-8 rounded-md border bg-background px-2"
        >
          {comparable.map((r) => (
            <option key={r.id} value={r.id}>
              {runLabel(r)}
            </option>
          ))}
        </select>
        <ArrowLeftRight aria-hidden="true" className="size-3.5 text-muted-foreground" />
        <label className="sr-only" htmlFor="compare-b">
          Later run
        </label>
        <select
          id="compare-b"
          data-testid="compare-run-b"
          value={b?.id}
          onChange={(e) => setBId(e.target.value)}
          className="h-8 rounded-md border bg-background px-2"
        >
          {comparable.map((r) => (
            <option key={r.id} value={r.id}>
              {runLabel(r)}
            </option>
          ))}
        </select>
        <span className="text-muted-foreground">
          Engines aligned per row — changed verdicts are highlighted.
        </span>
        <label className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground">
          <input
            type="checkbox"
            checked={highlight}
            onChange={(event) => setHighlight(event.target.checked)}
            className="size-3.5 accent-current"
          />
          Highlight changes
        </label>
      </div>

      <div className="relative overflow-x-auto">
        <div className="min-w-[560px] divide-y rounded-md border">
          <div className="grid grid-cols-[7rem_1fr_1fr] gap-3 bg-muted/40 px-3 py-2 text-xs font-medium text-muted-foreground">
            <span>Engine</span>
            <span>{a ? runLabel(a) : "—"}</span>
            <span>{b ? runLabel(b) : "—"}</span>
          </div>
          {engines.map((model) => {
            const av = byModel(aAnswers, model);
            const bv = byModel(bAnswers, model);
            const flipped = av && bv && av.mention !== bv.mention;
            // Column A stays the plain answer. Column B is the merged diff,
            // and only while the toggle is on — off must read exactly as before.
            const segments = highlight && av && bv ? diffWords(av.text, bv.text) : null;
            return (
              <div
                key={model}
                className={`grid grid-cols-[7rem_1fr_1fr] gap-3 px-3 py-2.5 text-sm ${
                  flipped ? "bg-primary/5" : ""
                }`}
              >
                <div className="flex flex-col gap-1">
                  <span className="break-words text-sm font-semibold">{engineName(model)}</span>
                  {flipped ? (
                    <Badge variant="outline" className="w-fit px-1.5 py-0 text-xs">
                      changed
                    </Badge>
                  ) : null}
                </div>
                {[av, bv].map((v, i) => (
                  <div key={i === 0 ? "a" : "b"} className="min-w-0">
                    {v ? (
                      <>
                        <div className="mb-1 flex flex-wrap items-center gap-1.5">
                          {isScoredAnswer(v) ? (
                            <StatusBadge status={v.mention ? "success" : "muted"}>
                              {v.mention ? "mentions you" : "no mention"}
                            </StatusBadge>
                          ) : (
                            <Badge
                              variant={engineOutcome(v) === "sample" ? "outline" : "destructive"}
                              className="px-1.5 py-0 text-xs"
                            >
                              {engineOutcome(v) === "sample" ? "sample answer" : outcomeLabel(v)}
                            </Badge>
                          )}
                        </div>
                        {segments && i === 1 ? (
                          <AnswerDiff segments={cleanDiffSegments(segments)} />
                        ) : (
                          <AnswerPlain text={v.text} entities={entities} />
                        )}
                      </>
                    ) : (
                      <p className="text-xs text-muted-foreground">not asked in this run</p>
                    )}
                  </div>
                ))}
                {av && bv ? (
                  <BrandChanges a={av.text} b={bv.text} entities={entities} comps={comps} />
                ) : null}
                {av && bv ? <SourceChanges a={av.text} b={bv.text} /> : null}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
