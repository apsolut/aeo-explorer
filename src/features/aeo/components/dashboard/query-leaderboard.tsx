import Link from "next/link";
import type { QueryLeaderboardRow } from "@/features/aeo/queries";
import { RelativeTime, SectionHeading } from "@/shared/components";
import { ChanceDots, chanceFromPercent } from "@/shared/components/growth/chance-dots";
import { guessIntent, IntentPill } from "@/shared/components/growth/intent-pill";
import { MiniSparkline } from "@/shared/components/growth/mini-sparkline";

/**
 * Questions table (DESIGN-SYSTEM.md §6.9): one row per buyer question with intent pill,
 * "mentioned in" %, chance-to-win dots and a trend sparkline. CSS grid, not <table>, so
 * every cell wraps instead of clipping; Trend and Runs drop below 768px.
 */
export function QuestionsTable({
  rows,
  rangeKey,
  orgSlug,
  footer,
}: {
  rows: QueryLeaderboardRow[];
  rangeKey: string;
  orgSlug: string;
  footer?: React.ReactNode;
}) {
  const base = `/app/${orgSlug}`;
  const cols =
    "grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 md:grid-cols-[minmax(0,1fr)_7rem_8.5rem_7rem]";
  return (
    <div className="overflow-hidden rounded-[18px] border bg-card text-card-foreground shadow-sm">
      <div
        className={`${cols} border-b bg-muted/50 px-5 py-3 text-xs font-bold text-muted-foreground`}
      >
        <span>Question buyers ask</span>
        <span className="hidden text-right md:block">Mentioned in</span>
        <span className="text-right md:text-left">Chance to win</span>
        <span className="hidden text-right md:block">Trend</span>
      </div>
      <ul className="divide-y">
        {rows.map((q) => (
          <li
            key={q.id}
            className={`${cols} items-center px-5 py-4 transition-colors hover:bg-muted/40`}
          >
            <div className="flex min-w-0 flex-col gap-1.5">
              <Link
                href={`${base}/monitor/${q.id}?range=${rangeKey}`}
                className="rounded-sm text-sm font-semibold leading-snug hover:underline focus-ring"
              >
                {q.prompt}
              </Link>
              <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <IntentPill intent={guessIntent(q.prompt)} />
                <span className="text-xs text-muted-foreground">
                  {q.lastRunAt == null ? (
                    "Not checked yet"
                  ) : q.runs === 0 ? (
                    "No checks in this period"
                  ) : (
                    <>
                      Checked <RelativeTime date={new Date(q.lastRunAt * 1000)} />
                      {q.isActive ? "" : " · paused"}
                    </>
                  )}
                </span>
                {q.avgVisibility != null ? (
                  <span className="text-xs font-bold tabular-nums md:hidden">
                    · mentioned in {q.avgVisibility}%
                  </span>
                ) : null}
              </span>
            </div>
            <span className="hidden text-right text-sm font-bold tabular-nums md:block">
              {q.avgVisibility != null ? (
                `${q.avgVisibility}%`
              ) : (
                <span className="font-normal text-muted-foreground">No data</span>
              )}
            </span>
            <span className="flex justify-end md:justify-start">
              {q.avgVisibility != null ? (
                <ChanceDots level={chanceFromPercent(q.avgVisibility)} />
              ) : (
                <span className="text-xs text-muted-foreground">Not enough data</span>
              )}
            </span>
            <span className="hidden justify-end md:flex">
              {q.spark.length > 1 ? (
                <MiniSparkline values={q.spark} className="text-coral" label="Mentions over time" />
              ) : (
                <span className="text-xs text-muted-foreground">Too few checks</span>
              )}
            </span>
          </li>
        ))}
      </ul>
      {footer ? <div className="border-t px-5 py-3 text-sm">{footer}</div> : null}
    </div>
  );
}

/** Overview block: the top questions in the window. */
export function QueryLeaderboard({
  rows,
  totalQueries,
  days,
  rangeKey,
  orgSlug,
}: {
  rows: QueryLeaderboardRow[];
  totalQueries: number;
  days: number;
  rangeKey: string;
  orgSlug: string;
}) {
  const base = `/app/${orgSlug}`;
  return (
    <section className="flex flex-col gap-3" data-testid="dash-top-queries">
      <SectionHeading
        title="Your buyer questions"
        description={`How often AI answers name you, per question, last ${days} days`}
        action={
          <Link
            href={`${base}/monitor`}
            className="text-sm font-semibold text-primary hover:underline"
          >
            All questions →
          </Link>
        }
      />
      <QuestionsTable
        rows={rows}
        rangeKey={rangeKey}
        orgSlug={orgSlug}
        footer={
          totalQueries > rows.length ? (
            <Link href={`${base}/monitor`} className="font-semibold text-primary hover:underline">
              See all {totalQueries} questions →
            </Link>
          ) : undefined
        }
      />
    </section>
  );
}
