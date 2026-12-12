import Link from "next/link";
import { ExportButton } from "@/features/aeo/components/reports/export-button";
import {
  CHANNEL_LABELS,
  classifySourceHost,
  isProviderRedirect,
} from "@/features/aeo/lib/source-channels";
import type { CitedSource } from "@/features/aeo/report-queries";
import { RelativeTime, SectionHeading } from "@/shared/components";
import { Badge } from "@/shared/components/ui/badge";

/**
 * Top cited sources — the pages engines lean on when answering your prompts.
 * The AEO analogue of referring domains, and the report that turns "we're
 * losing" into "go earn a mention here".
 *
 * Sources are only captured from runs executed after citation-URL extraction
 * shipped, so the empty state says so rather than implying you have no sources.
 */
export function CitedSources({
  sources,
  days,
  orgSlug,
  rangeKey,
  canRun,
}: {
  sources: CitedSource[];
  days: number;
  orgSlug: string;
  /** aeo:run (owner/admin). Read-only members get no "run a check" link. */
  canRun: boolean;
  /** When set, renders the CSV export button for this table. */
  rangeKey?: string;
}) {
  const base = `/app/${orgSlug}`;
  const top = sources.slice(0, 15);

  return (
    <section className="flex flex-col gap-3" data-testid="visibility-cited-sources">
      <SectionHeading
        title="Cited sources"
        description={`Domains the AI engines cited when answering your prompts — last ${days} days`}
        action={
          rangeKey ? (
            <ExportButton orgSlug={orgSlug} dataset="sources" filters={{ range: rangeKey }} />
          ) : undefined
        }
      />
      <div className="rounded-lg border bg-card p-4 text-card-foreground">
        {top.length === 0 ? (
          <div className="py-6 text-center text-sm text-muted-foreground">
            <p>No cited URLs captured in this window.</p>
            <p className="mt-1 text-xs">
              Engines don&apos;t always link their sources, and only checks run from now on record
              them.
              {canRun ? (
                <>
                  {" "}
                  <Link
                    href={`${base}/monitor`}
                    className="font-medium text-primary hover:underline"
                  >
                    Run a visibility check
                  </Link>
                </>
              ) : null}
            </p>
          </div>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Domains cited in AI answers</caption>
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Domain
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Citations
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Share
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Yours
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Engines
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    Last seen
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {top.map((s) => {
                  const channel = classifySourceHost(s.domain);
                  const redirect = s.sampleUrl ? isProviderRedirect(s.sampleUrl) : false;
                  const sourceParams = new URLSearchParams({ domain: s.domain });
                  if (rangeKey) sourceParams.set("range", rangeKey);
                  return (
                    <tr key={s.domain}>
                      <th scope="row" className="max-w-0 py-2 pr-3 text-left font-normal">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <Link
                            href={`${base}/citations?${sourceParams.toString()}`}
                            className="min-w-0 break-words font-medium hover:underline"
                          >
                            {s.domain}
                          </Link>
                          {s.sampleUrl ? (
                            <a
                              href={s.sampleUrl}
                              target="_blank"
                              rel="noopener noreferrer nofollow"
                              className="shrink-0 text-xs text-primary hover:underline"
                              aria-label={`Open a cited page on ${s.domain}`}
                            >
                              ↗
                            </a>
                          ) : null}
                          {redirect ? (
                            <Badge
                              variant="outline"
                              className="shrink-0 text-xs text-muted-foreground"
                              title="provider redirect — publisher unknown"
                            >
                              Redirect
                            </Badge>
                          ) : channel !== "other" ? (
                            <Badge
                              variant="outline"
                              className="shrink-0 text-xs text-muted-foreground"
                            >
                              {CHANNEL_LABELS[channel]}
                            </Badge>
                          ) : null}
                        </div>
                      </th>
                      <td className="py-2 pr-3 text-right tabular-nums">{s.citations}</td>
                      <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                        {s.share}%
                      </td>
                      <td className="py-2 pr-3 text-right">
                        {s.owned > 0 ? (
                          <span className="font-medium tabular-nums">{s.owned}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-xs text-muted-foreground">
                        {s.models.length > 2
                          ? `${s.models.slice(0, 2).join(", ")} +${s.models.length - 2}`
                          : s.models.join(", ") || "—"}
                      </td>
                      <td className="py-2 text-right text-xs text-muted-foreground">
                        {s.lastSeen ? <RelativeTime date={s.lastSeen} /> : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {sources.length > top.length ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Showing the top {top.length} of {sources.length} domains.
              </p>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
}
