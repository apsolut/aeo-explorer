import Link from "next/link";
import { ExportButton } from "@/features/aeo/components/reports/export-button";
import { filterHref } from "@/features/aeo/lib/constants";
import type { TopicRow } from "@/features/aeo/report-queries";
import { SectionHeading, StatusBadge } from "@/shared/components";
import type { BrandVoiceCopy } from "@/features/aeo/lib/brand-voice";

/**
 * Per-topic performance. aeoQueries.topic was set on every query and read by
 * nothing — yet "how are we doing on pricing questions?" is the grouping a CMO
 * actually thinks in, and it's the level where content decisions get made.
 */
export function TopicBreakdown({
  rows,
  days,
  orgSlug,
  rangeKey,
  voice,
  canExportArchive = false,
  canRun,
}: {
  rows: TopicRow[];
  days: number;
  orgSlug: string;
  rangeKey: string;
  voice: BrandVoiceCopy;
  /** Owner/admin only: renders the per-topic archive (zip) links. */
  canExportArchive?: boolean;
  /** aeo:run (owner/admin). Read-only members get no link to the editor. */
  canRun: boolean;
}) {
  const base = `/app/${orgSlug}`;
  // The breakdown labels topic-less prompts "Untagged"; the archive route's
  // reserved selector for topic IS NULL is "(untagged)".
  const topicParam = (topic: string) => (topic === "Untagged" ? "(untagged)" : topic);

  return (
    <section className="flex flex-col gap-3" data-testid="visibility-topics">
      <SectionHeading
        title="Performance by topic"
        description={`Where your prompts sit by subject — last ${days} days`}
        action={<ExportButton orgSlug={orgSlug} dataset="topics" filters={{ range: rangeKey }} />}
      />
      <div className="rounded-lg border bg-card p-4 text-card-foreground">
        {rows.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            No topics yet
            {canRun ? (
              <>
                {" "}
                — add a topic to your prompts in{" "}
                <Link href={`${base}/monitor`} className="font-medium text-primary hover:underline">
                  Monitor
                </Link>
              </>
            ) : null}
            .
          </p>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Visibility by topic</caption>
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Topic
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Prompts
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Checks
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    {voice.columnHeader}
                  </th>
                  <th scope="col" className="py-2 pr-3 text-right font-medium">
                    Share of voice
                  </th>
                  <th scope="col" className="py-2 text-right font-medium">
                    Visibility
                  </th>
                  {canExportArchive ? (
                    <th scope="col" className="py-2 pl-3 text-right font-medium">
                      <span className="sr-only">Export topic archive</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((r) => (
                  <tr key={r.topic}>
                    <th scope="row" className="max-w-0 py-2 pr-3 text-left font-normal">
                      <Link
                        href={filterHref(`${base}/visibility`, undefined, {
                          topic: r.topic,
                          range: rangeKey,
                        })}
                        className="block break-words font-medium hover:underline"
                      >
                        {r.topic}
                      </Link>
                    </th>
                    <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                      {r.queries}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums text-muted-foreground">
                      {r.runs}
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {r.ownedCitations}
                      <span className="text-muted-foreground"> / {r.totalCitations}</span>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums">
                      {r.ownedShare == null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        `${r.ownedShare}%`
                      )}
                    </td>
                    <td className="py-2 text-right">
                      {r.avgVisibility == null ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <StatusBadge status={r.avgVisibility >= 50 ? "success" : "muted"}>
                          {r.avgVisibility}%
                        </StatusBadge>
                      )}
                    </td>
                    {canExportArchive ? (
                      <td className="py-2 pl-3 text-right">
                        <a
                          href={`/api/orgs/${orgSlug}/export/archive?topic=${encodeURIComponent(topicParam(r.topic))}`}
                          download
                          className="text-xs font-medium text-primary hover:underline"
                          title="Everything recorded for this topic — prompts, runs, verbatim answers, citations — as CSV + JSON in one zip"
                        >
                          zip
                        </a>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
