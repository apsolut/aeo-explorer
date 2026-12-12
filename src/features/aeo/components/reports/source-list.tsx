import { ExternalLink, Link2Off } from "lucide-react";
import Link from "next/link";
import { engineName } from "@/features/aeo/lib/engine-names";
import { CHANNEL_LABELS, classifySourceHost } from "@/features/aeo/lib/source-channels";
import type { CitedSource } from "@/features/aeo/report-queries";
import { RelativeTime } from "@/shared/components";

/**
 * "Websites the engines quote" (DESIGN-SYSTEM.md §6.14): ranked domains with a tinted
 * share bar, the engines that quoted them and whether any quote named you. Grid rows
 * that wrap; no table, so nothing scrolls sideways at 390px.
 */
export function SourceList({
  sources,
  orgSlug,
  rangeKey,
}: {
  sources: CitedSource[];
  orgSlug: string;
  rangeKey: string;
}) {
  const base = `/app/${orgSlug}`;
  const top = sources.slice(0, 15);
  const max = Math.max(1, ...top.map((s) => s.citations));
  return (
    <ol
      className="overflow-hidden rounded-[18px] border bg-card shadow-sm"
      aria-label="Websites the engines quote"
    >
      {top.map((s, i) => {
        const channel = classifySourceHost(s.domain);
        const engines = [...new Set(s.models.map(engineName))];
        return (
          <li
            key={s.domain}
            className="relative grid grid-cols-[2rem_minmax(0,1fr)_auto] items-start gap-3 border-b px-5 py-4 last:border-b-0"
          >
            <span
              aria-hidden="true"
              className="absolute inset-y-1 left-1 rounded-xl bg-violet-soft"
              style={{ width: `calc(${Math.max(4, (s.citations / max) * 100)}% - 8px)` }}
            />
            <span className="relative pt-0.5 text-sm font-bold tabular-nums text-muted-foreground">
              {i + 1}
            </span>
            <div className="relative flex min-w-0 flex-col gap-1">
              <span className="flex flex-wrap items-center gap-2">
                <Link
                  href={`${base}/citations?${new URLSearchParams({ domain: s.domain, range: rangeKey }).toString()}`}
                  className="break-anywhere text-sm font-bold hover:underline"
                >
                  {s.domain}
                </Link>
                {s.sampleUrl ? (
                  <a
                    href={s.sampleUrl}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                    aria-label={`Open a quoted page on ${s.domain}`}
                  >
                    Open <ExternalLink aria-hidden="true" className="size-3.5" />
                  </a>
                ) : null}
                {channel !== "other" ? (
                  <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold text-muted-foreground">
                    {CHANNEL_LABELS[channel]}
                  </span>
                ) : null}
              </span>
              <span className="text-xs text-muted-foreground">
                Quoted by {engines.join(", ") || "unknown engines"}
                {s.owned > 0
                  ? ` · names you ${s.owned} ${s.owned === 1 ? "time" : "times"}`
                  : " · does not name you yet"}
                {s.lastSeen ? (
                  <>
                    {" "}
                    · last seen <RelativeTime date={s.lastSeen} />
                  </>
                ) : null}
              </span>
            </div>
            <span className="relative text-right">
              <span className="block text-sm font-bold tabular-nums">{s.share}%</span>
              <span className="block text-xs text-muted-foreground tabular-nums">
                {s.citations} quotes
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Graceful empty state for sources. Most engines answer from memory and share no links,
 * so "no sources" is normal, not an error: explain it and offer the useful next step.
 */
export function SourcesEmpty({
  mentionCount,
  orgSlug,
  days,
  canRun,
}: {
  mentionCount: number;
  orgSlug: string;
  days: number;
  /** aeo:run (owner/admin). Read-only members never see a "Run a check" link. */
  canRun: boolean;
}) {
  return (
    <div className="flex flex-col gap-4 rounded-[18px] border border-dashed bg-card p-6 sm:flex-row sm:items-start sm:p-7">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-violet-soft text-violet">
        <Link2Off aria-hidden="true" className="size-5" />
      </span>
      <div className="min-w-0 flex-1">
        <h3 className="text-base font-bold">No quoted websites in the last {days} days</h3>
        <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
          {mentionCount > 0
            ? `The engines mentioned brands ${mentionCount.toLocaleString("en-US")} times, but did not link to the pages they used. That is normal: most AI answers come from memory.`
            : "AI engines only list sources for some answers, and only checks run from now on save them."}{" "}
          Perplexity shares links most often, so it is the best engine to add if you want to see
          sources.
        </p>
        <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link
            href={canRun ? `/app/${orgSlug}/settings/ai-models` : `/app/${orgSlug}/models`}
            className="font-semibold text-primary hover:underline"
          >
            Check which engines are on →
          </Link>
          {canRun ? (
            <Link
              href={`/app/${orgSlug}/monitor`}
              className="font-semibold text-primary hover:underline"
            >
              Run a check now →
            </Link>
          ) : null}
        </p>
      </div>
    </div>
  );
}
