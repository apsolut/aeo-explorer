import { Sparkles } from "lucide-react";
import Link from "next/link";
import {
  AeoGettingStarted,
  findShowcaseWorkspace,
} from "@/features/aeo/components/aeo-getting-started";
import { stripMarkdownForPreview } from "@/features/aeo/lib/answer-markdown";
import { LivePreviewBanner } from "@/features/aeo/components/live-preview-banner";
import { ShowcaseSwitchCallout } from "@/features/aeo/components/showcase-switch-callout";
import { workspaceCapabilities } from "@/features/aeo/lib/capabilities";
import { BrandLeaderboard } from "@/features/aeo/components/dashboard/brand-leaderboard";
import { CoverageReceiptCard } from "@/features/aeo/components/dashboard/coverage-receipt";
import { getCoverageReceipt } from "@/features/aeo/coverage-receipt";
import { EngineCoverage } from "@/features/aeo/components/dashboard/engine-coverage";
import { QueryLeaderboard } from "@/features/aeo/components/dashboard/query-leaderboard";
import { RangeTabs } from "@/features/aeo/components/dashboard/range-tabs";
import { SampleDataBanner, SampleDataChip } from "@/features/aeo/components/sample-data-banner";
import { brandVoiceCopy } from "@/features/aeo/lib/brand-voice";
import { resolveDashboardRange } from "@/features/aeo/lib/constants";
import {
  computeTrendMeta,
  fetchActivityTrend,
  getActionRecommendations,
  getAeoAttention,
  getAeoProgress,
  getDashboardSnapshot,
  getDataQuality,
  getMonitorOverview,
  getOwnedVsMissingStats,
  getQueryLeaderboard,
  getVisibilityShare,
  listRecentCitations,
} from "@/features/aeo/queries";
import { domainOf } from "@/features/aeo/report-queries";
import { engineName } from "@/features/aeo/lib/engine-names";
import { HeadlineInsight } from "@/features/aeo/components/dashboard/headline-insight";
import { isAskAiEnabled } from "@/lib/config/features";
import { getAppContext } from "@/lib/tenancy";
import {
  AttentionList,
  ChartFrame,
  EmptyState,
  ErrorBoundary,
  KpiCard,
  RelativeTime,
  SectionHeading,
  Sparkline,
  StackedSeries,
  StatusBadge,
  TrendLine,
  WeeklyActionPlanPreview,
} from "@/shared/components";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";

type Delta = { text: string; direction: "up" | "down" | "flat" };

/** Signed point/count delta vs the previous window; "no prior period" when it doesn't exist. */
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

function humanizeEntity(entityId: string): string {
  return entityId.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default async function DashboardPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ range?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const range = resolveDashboardRange(sp?.range);
  const ctx = await getAppContext(orgSlug);
  const base = `/app/${orgSlug}`;
  const voice = brandVoiceCopy(ctx.org.brandVoice);
  const { canRun } = workspaceCapabilities(ctx);

  const [progress, monitorOverview, quality, ownedStats] = await Promise.all([
    getAeoProgress(ctx),
    getMonitorOverview(ctx),
    getDataQuality(ctx),
    getOwnedVsMissingStats(ctx),
  ]);

  const firstName = ctx.user.name?.trim().split(/\s+/)[0] || "there";
  const hour = new Date().getHours();
  const timeGreeting = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const today = new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());
  const lastRunDate =
    monitorOverview.lastRunAt != null && Number(monitorOverview.lastRunAt) > 0
      ? new Date(Number(monitorOverview.lastRunAt) * 1000)
      : null;

  const header = (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] font-extrabold leading-9 tracking-[-0.02em]">
          {timeGreeting}, {firstName}
        </h1>
        <p className="text-sm text-muted-foreground">
          {today} · <span className="capitalize">{ctx.member.role}</span>
          {lastRunDate && (
            <>
              {" "}
              ·{" "}
              <Badge
                variant="secondary"
                className="px-1.5 py-0 align-middle text-xs font-normal tracking-normal"
              >
                Last checked <RelativeTime date={lastRunDate} />
              </Badge>
            </>
          )}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <RangeTabs basePath={base} current={range.key} />
        {isAskAiEnabled() ? (
          <Button asChild size="sm" variant="outline">
            <Link href={`${base}/chat`}>
              <Sparkles aria-hidden="true" className="size-4" />
              Ask AI
            </Link>
          </Button>
        ) : (
          <Button
            asChild
            size="sm"
            variant="outline"
            className="text-muted-foreground"
            title="Built-in Ask AI is turned off here. Connect your own AI with MCP."
          >
            <Link href={`${base}/chat`}>
              <Sparkles aria-hidden="true" className="size-4 opacity-60" />
              <span className="opacity-70">Ask AI</span>
              <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-xs font-semibold">
                Use MCP
              </span>
            </Link>
          </Button>
        )}
      </div>
    </header>
  );

  // ---- Onboarding gates: one truthful empty path, never repeated per section ----
  if (progress.queryCount === 0) {
    // Fresh workspace: lead with the live showcase (real, read-only data) — an
    // empty dashboard is where people leave.
    const showcase = await findShowcaseWorkspace(ctx);
    return (
      <div className="flex w-full max-w-6xl flex-col gap-6">
        {header}
        <ShowcaseSwitchCallout showcase={showcase} />
        <LivePreviewBanner orgSlug={orgSlug} />
        <ErrorBoundary>
          <AeoGettingStarted
            ctx={ctx}
            progress={progress}
            monitorOverview={monitorOverview}
            ownedStats={ownedStats}
          />
        </ErrorBoundary>
        <EmptyState
          title={canRun ? "Add your first buyer question" : "No questions yet"}
          description={
            canRun
              ? "Add the questions your buyers ask AI assistants. Your visibility, share of voice and sources appear after the first check."
              : "An owner or admin adds the questions your buyers ask AI assistants. Visibility, share of voice and sources appear after the first check."
          }
          action={
            canRun ? (
              <Button asChild size="sm" data-testid="empty-cta-monitor">
                <Link href={`${base}/monitor`}>Add a question</Link>
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  if (progress.runCount === 0) {
    const { rows, totalQueries } = await getQueryLeaderboard(ctx, range.days, 6);
    const showcase = await findShowcaseWorkspace(ctx);
    return (
      <div className="flex w-full max-w-6xl flex-col gap-6">
        {header}
        <ShowcaseSwitchCallout showcase={showcase} />
        <LivePreviewBanner orgSlug={orgSlug} />
        {!quality.hasProviderKey ? <SampleDataBanner quality={quality} orgSlug={orgSlug} /> : null}
        <ErrorBoundary>
          <AeoGettingStarted
            ctx={ctx}
            progress={progress}
            monitorOverview={monitorOverview}
            ownedStats={ownedStats}
          />
        </ErrorBoundary>
        <EmptyState
          title={canRun ? "Run your first visibility check" : "No checks have run yet"}
          description={
            canRun
              ? "Your questions are ready. Run them to see how AI assistants answer and whether your brand is mentioned."
              : "Results appear here after an owner or admin runs the first check."
          }
          action={
            canRun ? (
              <Button asChild size="sm">
                <Link href={`${base}/monitor`}>Run your questions</Link>
              </Button>
            ) : undefined
          }
        />
        <ErrorBoundary>
          <QueryLeaderboard
            rows={rows}
            totalQueries={totalQueries}
            days={range.days}
            rangeKey={range.key}
            orgSlug={orgSlug}
          />
        </ErrorBoundary>
      </div>
    );
  }

  // ---- Full dashboard: every number below comes from the same windowed snapshot ----
  const [snapshot, shareRows, leaderboard, trend, attention, recommendations, evidence] =
    await Promise.all([
      getDashboardSnapshot(ctx, range.days),
      getVisibilityShare(ctx, range.days),
      getQueryLeaderboard(ctx, range.days, 6),
      fetchActivityTrend(ctx, range.days),
      getAeoAttention(ctx),
      getActionRecommendations(ctx),
      listRecentCitations(ctx, 5),
    ]);
  const receipt = await getCoverageReceipt(ctx, range.days).catch(() => null);

  const hasWindowData = snapshot.runs.count > 0 || snapshot.citations.total > 0;
  const sampleChip = snapshot.simulatedInWindow > 0 ? <SampleDataChip /> : null;

  const vis = snapshot.runs.avgVisibility;
  const engines = snapshot.models;
  const strongEngines = engines.filter((m) => m.rate >= 50).length;
  const chartEntities = snapshot.entities.map((e) => ({ id: e.entityId, label: e.label }));
  const ownedEntityId = snapshot.entities.find((e) => e.isOwned)?.entityId;
  const trendMeta = computeTrendMeta(trend);

  const windowEmptyAction =
    range.key !== "90d"
      ? { label: "View 90 days", href: `${base}?range=90d` }
      : { label: "Open questions", href: `${base}/monitor` };

  return (
    <div className="flex w-full max-w-6xl flex-col gap-8">
      {header}
      <LivePreviewBanner orgSlug={orgSlug} />

      <SampleDataBanner quality={quality} orgSlug={orgSlug} />

      {/* Headline insight first, then at most four KPI cards (DESIGN-SYSTEM.md §7.3). */}
      <ErrorBoundary>
        <HeadlineInsight
          snapshot={snapshot}
          days={range.days}
          nextStepsHref={`${base}/action-plans`}
          nextStepsCount={Math.min(3, recommendations.length)}
        />
      </ErrorBoundary>

      {/* KPI row — the single canonical KPI home; every value + delta is windowed */}
      <ErrorBoundary>
        <section className="flex flex-col gap-2" data-testid="dash-kpi-grid">
          <div className="flex items-center justify-end gap-2 px-0.5 text-xs text-muted-foreground">
            {sampleChip}
            <span>
              Last {range.days} days · compared with the previous {range.days}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard
              label="Mentioned in answers"
              hint="Share of AI answers to your questions that name your brand."
              value={vis != null ? `${vis}%` : "—"}
              delta={
                vis == null
                  ? { text: `no runs in the last ${range.days} days`, direction: "flat" }
                  : windowDelta(vis, snapshot.runs.prevAvgVisibility, " pts")
              }
              sparkline={
                snapshot.runs.count > 0 ? (
                  <Sparkline data={snapshot.runs.dailyVisibility} height={36} />
                ) : undefined
              }
            />
            <KpiCard
              label="Share of voice"
              hint="Your slice of all brand mentions, you and competitors together."
              value={
                snapshot.citations.ownedShare != null ? `${snapshot.citations.ownedShare}%` : "—"
              }
              delta={windowDelta(
                snapshot.citations.ownedShare,
                snapshot.citations.prevOwnedShare,
                " pts",
              )}
            />
            <KpiCard
              label="Times you were named"
              hint="How many AI answers mentioned you in this period."
              value={String(snapshot.citations.owned)}
              delta={windowDelta(snapshot.citations.owned, snapshot.citations.prevOwned)}
              sparkline={
                snapshot.citations.total > 0 ? (
                  <Sparkline data={snapshot.citations.dailyOwned} height={36} />
                ) : undefined
              }
            />
            <KpiCard
              label="Engines that recommend you"
              hint="AI engines that mention you in at least half of their answers."
              value={engines.length > 0 ? `${strongEngines} of ${engines.length}` : "—"}
              delta={
                engines.length > 0
                  ? {
                      text: `${engines.length - strongEngines} below 50%`,
                      direction: "flat",
                    }
                  : { text: `no answers in window`, direction: "flat" }
              }
            />
          </div>
        </section>
      </ErrorBoundary>

      <ErrorBoundary>
        <AeoGettingStarted
          ctx={ctx}
          progress={progress}
          monitorOverview={monitorOverview}
          ownedStats={ownedStats}
        />
      </ErrorBoundary>

      {/* Share of voice — headline computed from the same citation rows the chart plots */}
      <ErrorBoundary>
        <section className="flex flex-col gap-3" data-testid="dash-visibility-section">
          <SectionHeading
            title="Share of voice"
            description={`Brands mentioned in AI answers to your questions, last ${range.days} days`}
            action={
              <span className="flex items-center gap-2">
                {sampleChip}
                <Link
                  href={`${base}/visibility`}
                  className="text-sm font-semibold text-primary hover:underline"
                >
                  Full breakdown →
                </Link>
              </span>
            }
          />
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 xl:grid-cols-3">
            <ChartFrame
              title={`Share of voice — last ${range.days} days`}
              value={
                snapshot.citations.ownedShare != null
                  ? `${snapshot.citations.ownedShare}% ${voice.inline}`
                  : undefined
              }
              delta={
                windowDelta(
                  snapshot.citations.ownedShare,
                  snapshot.citations.prevOwnedShare,
                  " pts",
                ) ?? undefined
              }
              size="lg"
              className="xl:col-span-2"
              empty={
                shareRows.length === 0 || chartEntities.length === 0
                  ? {
                      message: `No brand mentions in the last ${range.days} days.`,
                      action: windowEmptyAction,
                    }
                  : false
              }
            >
              {shareRows.length > 0 && chartEntities.length > 0 ? (
                <StackedSeries
                  data={shareRows}
                  entities={chartEntities}
                  mode="area"
                  valueMode="normalized"
                  primaryEntityId={ownedEntityId}
                />
              ) : null}
            </ChartFrame>
            {snapshot.entities.length > 0 ? (
              <BrandLeaderboard entities={snapshot.entities} days={range.days} orgSlug={orgSlug} />
            ) : (
              <ChartFrame
                title={`Mentions by brand — last ${range.days} days`}
                size="lg"
                empty={{
                  message: `No brand mentions in the last ${range.days} days.`,
                  action: windowEmptyAction,
                }}
              >
                {null}
              </ChartFrame>
            )}
          </div>
        </section>
      </ErrorBoundary>

      {/* Top queries — per-prompt performance, linking into the query detail page */}
      <ErrorBoundary>
        <QueryLeaderboard
          rows={leaderboard.rows}
          totalQueries={leaderboard.totalQueries}
          days={range.days}
          rangeKey={range.key}
          orgSlug={orgSlug}
        />
      </ErrorBoundary>

      {/* What changed — honest two-window comparison + triage list */}
      <ErrorBoundary>
        <section className="flex flex-col gap-3" data-testid="dash-changes-section">
          <SectionHeading
            title="What changed"
            action={
              <Link
                href={`${base}/activity`}
                className="text-sm font-semibold text-primary hover:underline"
              >
                Full activity →
              </Link>
            }
          />
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 xl:grid-cols-3">
            <ChartFrame
              title={`Brand mentions per day — last ${range.days} days vs previous ${range.days}`}
              value={hasWindowData ? trendMeta.value : undefined}
              delta={hasWindowData ? trendMeta.delta : undefined}
              size="md"
              className="xl:col-span-2"
              empty={
                trend.length === 0
                  ? {
                      message: `No mentions recorded in the last ${range.days} days.`,
                      action: windowEmptyAction,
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
            <div className="flex flex-col gap-2">
              <p className="px-0.5 text-sm text-muted-foreground">Needs attention</p>
              <AttentionList items={attention} className="flex-1" />
            </div>
          </div>
        </section>
      </ErrorBoundary>

      {/* Coverage by AI engine — windowed mention rates with real deltas */}
      <ErrorBoundary>
        <EngineCoverage
          models={engines}
          days={range.days}
          orgSlug={orgSlug}
          hasProviderKey={quality.hasProviderKey}
          simulatedInWindow={snapshot.simulatedInWindow}
          canRun={canRun}
        />
      </ErrorBoundary>

      {/* Honest scan receipt: what was checked, counted from stored rows, gaps stated */}
      {receipt ? (
        <ErrorBoundary>
          <CoverageReceiptCard receipt={receipt} orgSlug={orgSlug} />
        </ErrorBoundary>
      ) : null}

      {/* This week's plan + the evidence behind the numbers */}
      <ErrorBoundary>
        <section className="flex flex-col gap-3" data-testid="dash-plan-section">
          <SectionHeading
            title="Your next steps"
            description="The few things most likely to move your numbers this week."
            action={
              <Link
                href={`${base}/action-plans`}
                className="text-sm font-semibold text-primary hover:underline"
              >
                All next steps →
              </Link>
            }
          />
          <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0 lg:grid-cols-2">
            <div data-tour="next-steps" className="min-w-0">
              <WeeklyActionPlanPreview
                items={recommendations}
                href={`${base}/action-plans`}
                max={3}
              />
            </div>
            <div className="rounded-[18px] border bg-card p-5 text-card-foreground shadow-sm">
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-sm font-bold">What the engines said</p>
                <Link
                  href={`${base}/citations`}
                  className="text-sm font-semibold text-primary hover:underline"
                >
                  All sources →
                </Link>
              </div>
              {evidence.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Quotes from AI answers appear here once a check finds a brand mention.
                </p>
              ) : (
                <ul className="mt-2 divide-y" aria-label="Latest evidence snippets">
                  {evidence.map((c) => (
                    <li key={c.id} className="space-y-1 py-2.5">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <StatusBadge status={c.isOwned ? "info" : "muted"}>
                          {c.isOwned ? voice.badge : "Competitor"}
                        </StatusBadge>
                        <span className="font-medium">{c.label ?? humanizeEntity(c.entityId)}</span>
                        <Badge variant="outline" className="px-1.5 py-0 text-xs">
                          {engineName(c.model)}
                        </Badge>
                        {c.simulated ? <SampleDataChip /> : null}
                        {c.citationUrl ? (
                          <a
                            href={c.citationUrl}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="text-xs text-primary hover:underline"
                            title={c.citationUrl}
                          >
                            {domainOf(c.citationUrl)} ↗
                          </a>
                        ) : null}
                        <span className="ml-auto text-muted-foreground">
                          {c.createdAt ? <RelativeTime date={c.createdAt} /> : null}
                        </span>
                      </div>
                      {c.snippet ? (
                        <p className="text-sm text-muted-foreground">
                          “{stripMarkdownForPreview(c.snippet)}”
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      </ErrorBoundary>
    </div>
  );
}
