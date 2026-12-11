import type { BrandVoiceCopy } from "@/features/aeo/lib/brand-voice";
import type { SourceChannel } from "@/features/aeo/lib/source-channels";
import { buildSourceMix } from "@/features/aeo/lib/source-mix";
import { EmptyState } from "@/shared/components";

export const SOURCE_CHANNEL_CLASSES: Record<SourceChannel, string> = {
  review: "bg-primary",
  blog: "bg-good",
  news: "bg-amber-500",
  forum: "bg-sky-500",
  social: "bg-violet-500",
  docs: "bg-bad",
  other: "bg-muted-foreground/40",
};

export function SourceMix({
  sources,
  voice,
}: {
  sources: Array<{ domain: string; citations: number; sampleUrl?: string | null }>;
  voice: BrandVoiceCopy;
}) {
  const { slices, redirectDomains } = buildSourceMix(sources);

  return (
    <section
      className="rounded-lg border bg-card p-4 text-card-foreground"
      data-testid="visibility-source-mix"
      aria-label={`Source mix for ${voice.inline}`}
    >
      <div>
        <h3 className="text-sm font-medium">Source mix</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Where the engines got their information
        </p>
      </div>

      {slices.length === 0 ? (
        <EmptyState
          title="No cited sources yet"
          description="Sources appear once engines cite URLs in their answers."
          className="mt-4 border-0 py-8"
        />
      ) : (
        <>
          <div
            className="mt-4 flex h-3 w-full overflow-hidden rounded-full bg-muted"
            aria-label="Source mix by citation share"
            data-testid="source-mix-bar"
          >
            {slices.map((slice) => (
              <div
                key={slice.channel}
                className={SOURCE_CHANNEL_CLASSES[slice.channel]}
                style={{ width: `${slice.percent}%` }}
                title={`${slice.label} — ${slice.citations} citations (${slice.percent}%)`}
                data-testid={`source-mix-segment-${slice.channel}`}
              />
            ))}
          </div>

          <ul className="mt-4 grid gap-2 sm:grid-cols-2" aria-label="Source mix legend">
            {slices.map((slice) => (
              <li key={slice.channel} className="flex min-w-0 items-center gap-2 text-xs">
                <span
                  className={`size-2.5 shrink-0 rounded-sm ${SOURCE_CHANNEL_CLASSES[slice.channel]}`}
                  aria-hidden="true"
                />
                <span className="min-w-0 flex-1 break-words font-medium">{slice.label}</span>
                <span className="shrink-0 font-medium tabular-nums">{slice.percent}%</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {slice.citations} citation{slice.citations === 1 ? "" : "s"}
                </span>
                {slice.topDomain ? (
                  <span className="max-w-36 break-words text-xs text-muted-foreground">
                    top: {slice.topDomain}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}

      {redirectDomains > 0 ? (
        <p className="mt-3 text-xs text-muted-foreground">
          {redirectDomains === 1
            ? "1 source was a provider redirect link"
            : `${redirectDomains} sources were provider redirect links`}{" "}
          and could not be attributed to a publisher.
        </p>
      ) : null}
    </section>
  );
}
