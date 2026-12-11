import Link from "next/link";
import type { BrandVoiceCopy } from "@/features/aeo/lib/brand-voice";
import type { GapSource, UncitedPromptRow } from "@/features/aeo/report-queries";
import { EmptyState, RelativeTime } from "@/shared/components";
import { Badge } from "@/shared/components/ui/badge";

export function AnswerGaps({
  uncited,
  gapSources,
  voice,
  basePath,
  range,
}: {
  uncited: UncitedPromptRow[];
  gapSources: GapSource[];
  voice: BrandVoiceCopy;
  basePath: string;
  range: number;
}) {
  const invisibleTitle =
    voice.inline === "you"
      ? "Prompts where you’re invisible"
      : `Prompts where ${voice.inline} is invisible`;
  const absentSourcesTitle =
    voice.inline === "you"
      ? "Sources cited when you’re absent"
      : `Sources cited when ${voice.inline} is absent`;

  return (
    <div className="grid gap-4 lg:grid-cols-2" data-testid="visibility-answer-gaps">
      <div className="flex min-w-0 flex-col rounded-lg border bg-card p-4 text-card-foreground">
        <div>
          <h3 className="text-sm font-medium">{invisibleTitle}</h3>
          <p className="mt-1 text-xs text-muted-foreground">Last {range} days</p>
        </div>
        {uncited.length === 0 ? (
          <EmptyState
            title={`No prompt in this window cites competitors without citing ${voice.inline}.`}
            className="mt-4 flex-1 border-0 py-8"
          />
        ) : (
          <ul className="mt-3 divide-y" aria-label={invisibleTitle}>
            {uncited.map((row) => (
              <li key={row.queryId} className="py-3 first:pt-0 last:pb-0">
                <Link
                  href={`${basePath}/monitor/${encodeURIComponent(row.queryId)}`}
                  className="text-sm font-medium hover:underline"
                >
                  {row.prompt}
                </Link>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {row.topic ? (
                    <Badge variant="outline" className="max-w-40 break-words px-1.5 py-0 text-xs">
                      {row.topic}
                    </Badge>
                  ) : null}
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {row.competitorCitations} competitor citation
                    {row.competitorCitations === 1 ? "" : "s"}
                  </span>
                  {row.topCompetitor ? (
                    <Badge variant="secondary" className="max-w-48 break-words px-1.5 py-0 text-xs">
                      top: {row.topCompetitor.label}
                    </Badge>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex min-w-0 flex-col rounded-lg border bg-card p-4 text-card-foreground">
        <div>
          <h3 className="text-sm font-medium">{absentSourcesTitle}</h3>
          <p className="mt-1 text-xs text-muted-foreground">Last {range} days</p>
        </div>
        {gapSources.length === 0 ? (
          <EmptyState
            title={`No third-party sources found in answers where ${voice.inline} was absent.`}
            className="mt-4 flex-1 border-0 py-8"
          />
        ) : (
          <ul className="mt-3 divide-y" aria-label="Gap sources">
            {gapSources.map((source) => (
              <li key={source.domain} className="flex items-center gap-2 py-2.5 first:pt-0">
                <img
                  src={`https://www.google.com/s2/favicons?domain=${encodeURIComponent(source.domain)}&sz=32`}
                  alt=""
                  width={20}
                  height={20}
                  className="size-5 shrink-0 rounded-sm"
                  loading="lazy"
                />
                <div className="min-w-0 flex-1">
                  <a
                    href={source.sampleUrl}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="block break-words text-sm font-medium hover:underline"
                  >
                    {source.domain}
                  </a>
                  <p className="break-words font-mono text-xs text-muted-foreground">
                    {source.models.join(", ") || "unknown model"}
                  </p>
                </div>
                <span className="shrink-0 text-xs font-medium tabular-nums">×{source.count}</span>
                <span className="w-24 shrink-0 text-right text-xs text-muted-foreground">
                  {source.lastSeen ? <RelativeTime date={new Date(source.lastSeen * 1000)} /> : "—"}
                </span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-auto border-t pt-3 text-xs text-muted-foreground">
          Earn a mention on these pages to appear in answers that currently skip {voice.inline}.
        </p>
      </div>
    </div>
  );
}
