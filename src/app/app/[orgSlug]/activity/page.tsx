import Link from "next/link";
import { RangeTabs } from "@/features/aeo/components/dashboard/range-tabs";
import { EventStream } from "@/features/aeo/components/reports/event-stream";
import {
  type AnalyticsFilters,
  resolveDashboardRange,
  resolvePage,
} from "@/features/aeo/lib/constants";
import { computeTrendMeta, fetchActivityTrend, getAeoAttention } from "@/features/aeo/queries";
import { getActivityEvents, getActivityStats } from "@/features/aeo/report-queries";
import { workspaceCapabilities } from "@/features/aeo/lib/capabilities";
import { getAppContext } from "@/lib/tenancy";
import {
  AttentionList,
  ChartFrame,
  ErrorBoundary,
  KpiCard,
  SectionHeading,
  TrendLine,
} from "@/shared/components";
import { Button } from "@/shared/components/ui/button";

type Delta = { text: string; direction: "up" | "down" | "flat" };

function windowDelta(
  current: number | null,
  previous: number | null,
  unit = "",
): Delta | undefined {
  if (current == null) return undefined;
  if (previous == null) return { text: "no prior period", direction: "flat" };
  const d = current - previous;
  return {
    text: `${d >= 0 ? "+" : ""}${d}${unit}`,
    direction: d > 0 ? "up" : d < 0 ? "down" : "flat",
  };
}

/**
 * Activity — what changed, and how the checks themselves are behaving.
 *
 * Was a hardcoded list of the 8 most recent runs: a log with no filters, no
 * paging and no route into a run. It now leads with derived change events
 * (a brand entering or leaving the answers, visibility moving run over run),
 * and surfaces the run health columns — engine count, latency, sample-data
 * flag — that were being stored and never shown.
 */
export default async function ActivityPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<AnalyticsFilters>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const range = resolveDashboardRange(sp?.range);
  const page = resolvePage(sp?.page);
  const ctx = await getAppContext(orgSlug);
  const { canRun } = workspaceCapabilities(ctx);
  const base = `/app/${orgSlug}`;
  const self = `${base}/activity`;

  const filters: AnalyticsFilters = {
    range: range.key,
    type: sp?.type ?? "all",
    page: String(page),
  };

  const [stats, events, trend, attention] = await Promise.all([
    getActivityStats(ctx, range.days),
    getActivityEvents(ctx, { days: range.days, page, type: filters.type }),
    fetchActivityTrend(ctx, range.days).catch(() => []),
    getAeoAttention(ctx).catch(() => []),
  ]);

  const trendMeta = computeTrendMeta(trend);
  const latency = stats.avgLatencyMs;

  return (
    <div className="flex w-full max-w-6xl flex-col gap-8">
      <ErrorBoundary>
        <SectionHeading
          title="Activity"
          description={`What changed across your prompts — last ${range.days} days, compared with the previous ${range.days}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <RangeTabs basePath={self} current={range.key} filters={filters} />
              <Button asChild size="sm" variant="outline" data-testid="back-to-dash">
                <Link href={base} aria-label="Back to dashboard">
                  ← Dashboard
                </Link>
              </Button>
            </div>
          }
        />
      </ErrorBoundary>

      {/* Throughput and health of the checks themselves */}
      <ErrorBoundary>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="activity-kpis">
          <KpiCard
            label="Checks run"
            value={String(stats.runs)}
            delta={windowDelta(stats.runs, stats.prevRuns)}
          />
          <KpiCard
            label="Average visibility"
            value={stats.avgVisibility != null ? `${stats.avgVisibility}%` : "—"}
            delta={windowDelta(stats.avgVisibility, stats.prevAvgVisibility, " pts")}
          />
          <KpiCard
            label="Prompts covered"
            value={String(stats.queriesCovered)}
            delta={{
              text: `${stats.answers} engine answers`,
              direction: "flat",
            }}
          />
          <KpiCard
            label="Avg response time"
            value={latency != null ? `${(latency / 1000).toFixed(1)}s` : "—"}
            delta={
              stats.simulatedAnswers > 0
                ? { text: `${stats.simulatedAnswers} simulated`, direction: "flat" }
                : { text: "all live answers", direction: "flat" }
            }
          />
        </section>
      </ErrorBoundary>

      <ErrorBoundary>
        <ChartFrame
          title={`Brand mentions per day — last ${range.days} days vs previous ${range.days}`}
          value={trend.length > 0 ? trendMeta.value : undefined}
          delta={trend.length > 0 ? trendMeta.delta : undefined}
          size="lg"
          empty={
            trend.length === 0
              ? {
                  message: `No brand mentions recorded in the last ${range.days} days.`,
                  action: canRun ? { label: "Open Monitor", href: `${base}/monitor` } : undefined,
                }
              : false
          }
        >
          {trend.length > 0 ? (
            <TrendLine
              data={trend}
              series={[
                { key: "value", label: "This period" },
                { key: "previous", label: "Previous period", previous: true },
              ]}
            />
          ) : null}
        </ChartFrame>
      </ErrorBoundary>

      <ErrorBoundary>
        <EventStream
          page={events}
          basePath={self}
          filters={filters}
          orgSlug={orgSlug}
          canRun={canRun}
        />
      </ErrorBoundary>

      <ErrorBoundary>
        <section className="flex flex-col gap-3">
          <SectionHeading
            title="Needs attention"
            description="Prompts where your visibility is weak or a rival is pulling ahead"
          />
          <AttentionList items={attention} />
        </section>
      </ErrorBoundary>
    </div>
  );
}
