import Link from "next/link";
import { EngineCoverage } from "@/features/aeo/components/dashboard/engine-coverage";
import { RangeTabs } from "@/features/aeo/components/dashboard/range-tabs";
import { AnswerGaps } from "@/features/aeo/components/reports/answer-gaps";
import { BrandTable } from "@/features/aeo/components/reports/brand-table";
import { CitedSources } from "@/features/aeo/components/reports/cited-sources";
import { ExportButton } from "@/features/aeo/components/reports/export-button";
import { FilterBar } from "@/features/aeo/components/reports/filter-bar";
import { Movers } from "@/features/aeo/components/reports/movers";
import { SourceMix } from "@/features/aeo/components/reports/source-mix";
import { TopicBreakdown } from "@/features/aeo/components/reports/topic-breakdown";
import { SampleDataChip } from "@/features/aeo/components/sample-data-banner";
import { brandVoiceCopy } from "@/features/aeo/lib/brand-voice";
import { type AnalyticsFilters, resolveDashboardRange } from "@/features/aeo/lib/constants";
import { getDashboardSnapshot, getDataQuality, getVisibilityShare } from "@/features/aeo/queries";
import {
  getBrandTable,
  getCitedSources,
  getGapSources,
  getTopicBreakdown,
  getUncitedPrompts,
  getVisibilityFacets,
} from "@/features/aeo/report-queries";
import { isProtectedOrg } from "@/lib/config/protected-orgs";
import { workspaceCapabilities } from "@/features/aeo/lib/capabilities";
import { can, getAppContext } from "@/lib/tenancy";
import {
  ChartFrame,
  ErrorBoundary,
  KpiCard,
  SectionHeading,
  Sparkline,
  StackedSeries,
} from "@/shared/components";
import { Button } from "@/shared/components/ui/button";

type Delta = { text: string; direction: "up" | "down" | "flat" };

/** Signed delta vs the previous window; "no prior period" when there isn't one. */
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
 * Visibility — the full breakdown the dashboard links into.
 *
 * It previously rendered two charts over a fixed 30 days, which made the
 * drill-down shallower than the overview pointing at it. It now carries the
 * range control, a KPI row, movers, the complete brand table, topic and engine
 * segments, and cited sources — every one of them filterable through the URL
 * and exportable.
 */
export default async function VisibilityPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<AnalyticsFilters>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const range = resolveDashboardRange(sp?.range);
  const ctx = await getAppContext(orgSlug);
  const base = `/app/${orgSlug}`;
  const self = `${base}/visibility`;
  const voice = brandVoiceCopy(ctx.org.brandVoice);
  const { canRun } = workspaceCapabilities(ctx);
  // Archive links mirror the archive route's own gate: owner/admin, and on the
  // protected showcase org owner only (visitor chat/usage data lives there).
  const canExportArchive =
    can(ctx.member.role, "org:update") &&
    (!isProtectedOrg(ctx.org.id) || ctx.member.role === "owner");

  // Normalised so every link and query below reads the same filter state.
  const filters: AnalyticsFilters = {
    range: range.key,
    model: sp?.model,
    topic: sp?.topic,
    entity: sp?.entity,
    owned: sp?.owned,
    queryId: sp?.queryId,
  };

  // One filter object for every report on the page. Passing a subset here is
  // what makes a filter chip lie — the URL says "Topic: Pricing" while half
  // the page still renders everything.
  const queryFilters = {
    model: filters.model,
    entityId: filters.entity,
    topic: filters.topic,
    queryId: filters.queryId,
    owned: filters.owned,
  };

  const [
    snapshot,
    shareRows,
    brands,
    topics,
    sources,
    uncitedPrompts,
    gapSources,
    facets,
    quality,
  ] = await Promise.all([
    getDashboardSnapshot(ctx, range.days),
    getVisibilityShare(ctx, range.days).catch(() => []),
    getBrandTable(ctx, range.days, queryFilters),
    getTopicBreakdown(ctx, range.days),
    getCitedSources(ctx, range.days, queryFilters),
    getUncitedPrompts(ctx, range.days, queryFilters).catch(() => []),
    getGapSources(ctx, range.days, queryFilters).catch(() => []),
    getVisibilityFacets(ctx),
    getDataQuality(ctx),
  ]);

  const chartEntities = snapshot.entities.map((e) => ({ id: e.entityId, label: e.label }));
  const ownedEntityId = snapshot.entities.find((e) => e.isOwned)?.entityId;
  const engines = snapshot.models.filter((m) => !filters.model || m.model === filters.model);
  const strongEngines = engines.filter((m) => m.rate >= 50).length;
  const sampleChip = snapshot.simulatedInWindow > 0 ? <SampleDataChip /> : null;

  const windowEmptyAction =
    range.key !== "90d"
      ? { label: "View 90 days", href: `${self}?range=90d` }
      : canRun
        ? { label: "Open Monitor", href: `${base}/monitor` }
        : undefined;

  return (
    <div className="flex w-full max-w-6xl flex-col gap-8">
      <ErrorBoundary>
        <SectionHeading
          title="Visibility"
          description={`Who owns the AI answers to your prompts — last ${range.days} days, compared with the previous ${range.days}`}
          action={
            <div className="flex flex-wrap items-center gap-2">
              <RangeTabs basePath={self} current={range.key} filters={filters} />
              <ExportButton orgSlug={orgSlug} dataset="brands" filters={filters} />
              <ExportButton
                orgSlug={orgSlug}
                dataset="mentions"
                filters={filters}
                label="Export mentions"
              />
              {/* Verbatim answers, not a snippet: the file a human reads or
                  forwards. Honours the same window and filters as the page. */}
              <ExportButton
                orgSlug={orgSlug}
                dataset="answers"
                filters={filters}
                label="Export answers"
              />
            </div>
          }
        />
      </ErrorBoundary>

      <ErrorBoundary>
        <FilterBar basePath={self} filters={filters} facets={facets} voice={voice} />
      </ErrorBoundary>

      {/* KPI row — same windowed snapshot the dashboard uses, so figures agree */}
      <ErrorBoundary>
        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="vis-kpi-grid">
          <KpiCard
            label="Share of voice"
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
            label="Brand mentions"
            value={String(snapshot.citations.owned)}
            delta={windowDelta(snapshot.citations.owned, snapshot.citations.prevOwned)}
            sparkline={
              snapshot.citations.total > 0 ? (
                <Sparkline data={snapshot.citations.dailyOwned} height={36} />
              ) : undefined
            }
          />
          <KpiCard
            label="Brands competing"
            value={String(brands.length)}
            delta={{
              text: `${brands.filter((b) => (b.change ?? 0) > 0).length} gaining`,
              direction: "flat",
            }}
          />
          <KpiCard
            label="Engine coverage"
            value={engines.length > 0 ? `${strongEngines} of ${engines.length}` : "—"}
            delta={
              engines.length > 0
                ? { text: `${engines.length - strongEngines} below 50%`, direction: "flat" }
                : { text: "no answers in window", direction: "flat" }
            }
          />
        </section>
      </ErrorBoundary>

      {/* Share of voice over time */}
      <ErrorBoundary>
        <ChartFrame
          title={`Share of voice — last ${range.days} days`}
          value={
            snapshot.citations.ownedShare != null
              ? `${snapshot.citations.ownedShare}% ${voice.inline}`
              : undefined
          }
          delta={
            windowDelta(snapshot.citations.ownedShare, snapshot.citations.prevOwnedShare, " pts") ??
            undefined
          }
          size="lg"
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
      </ErrorBoundary>

      {/* What moved — the report Ahrefs and Semrush lead with */}
      <ErrorBoundary>
        <section className="flex flex-col gap-3">
          <SectionHeading
            title="Movers"
            description={`Biggest changes in mentions vs the previous ${range.days} days`}
            action={sampleChip}
          />
          <Movers
            rows={brands}
            days={range.days}
            orgSlug={orgSlug}
            rangeKey={range.key}
            voice={voice}
          />
        </section>
      </ErrorBoundary>

      {/* The full brand table — every entity, sortable, not a top-six teaser */}
      <ErrorBoundary>
        <section className="flex flex-col gap-3" data-testid="vis-brand-table">
          <SectionHeading
            title="All brands"
            description={`Every brand mentioned in answers to your prompts — last ${range.days} days`}
            action={
              <Link
                href={`${base}/competitors`}
                className="text-xs font-medium text-primary hover:underline"
              >
                Manage competitors →
              </Link>
            }
          />
          <BrandTable
            rows={brands}
            days={range.days}
            orgSlug={orgSlug}
            rangeKey={range.key}
            voice={voice}
          />
        </section>
      </ErrorBoundary>

      <ErrorBoundary>
        <TopicBreakdown
          rows={topics}
          days={range.days}
          orgSlug={orgSlug}
          rangeKey={range.key}
          voice={voice}
          canExportArchive={canExportArchive}
          canRun={canRun}
        />
      </ErrorBoundary>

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

      <ErrorBoundary>
        <SourceMix sources={sources} voice={voice} />
      </ErrorBoundary>

      <ErrorBoundary>
        <CitedSources
          sources={sources}
          days={range.days}
          orgSlug={orgSlug}
          rangeKey={range.key}
          canRun={canRun}
        />
      </ErrorBoundary>

      <ErrorBoundary>
        <section className="flex flex-col gap-3">
          <SectionHeading
            title="Answer gaps"
            description={`Where competitors and third-party sources appear while ${voice.inline === "you" ? "you do not" : `${voice.inline} does not`} — last ${range.days} days`}
          />
          <AnswerGaps
            uncited={uncitedPrompts}
            gapSources={gapSources}
            voice={voice}
            basePath={base}
            range={range.days}
          />
        </section>
      </ErrorBoundary>

      <div className="flex justify-end">
        <Button asChild size="sm" variant="outline" data-testid="back-to-dash">
          <Link href={base} aria-label="Back to dashboard">
            ← Dashboard
          </Link>
        </Button>
      </div>
    </div>
  );
}
