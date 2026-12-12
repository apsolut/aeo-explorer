import Link from "next/link";
import { EngineCoverage } from "@/features/aeo/components/dashboard/engine-coverage";
import { RangeTabs } from "@/features/aeo/components/dashboard/range-tabs";
import { ModelVisibilityChart } from "@/features/aeo/components/model-visibility-chart";
import { ModelsStatusSummary } from "@/features/aeo/components/models-status-summary";
import { type AnalyticsFilters, resolveDashboardRange } from "@/features/aeo/lib/constants";
import {
  getDashboardSnapshot,
  getDataQuality,
  getEffectiveAeoModels,
  getModelChartRuns,
  getModelsSummary,
} from "@/features/aeo/queries";
import { workspaceCapabilities } from "@/features/aeo/lib/capabilities";
import { can, getAppContext } from "@/lib/tenancy";
import { EmptyState, ErrorBoundary, SectionHeading } from "@/shared/components";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";

export default async function ModelsPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<AnalyticsFilters>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const range = resolveDashboardRange(sp?.range);
  const ctx = await getAppContext(orgSlug);
  const { canRun } = workspaceCapabilities(ctx);
  const self = `/app/${orgSlug}/models`;
  const filters: AnalyticsFilters = { range: range.key };

  const [modelStats, modelRuns, effectiveModels, snapshot, quality] = await Promise.all([
    getModelsSummary(ctx).catch(() => []),
    getModelChartRuns(ctx).catch(() => []),
    getEffectiveAeoModels(ctx).catch(() => []),
    getDashboardSnapshot(ctx, range.days),
    getDataQuality(ctx),
  ]);

  const chartRuns = Array.isArray(modelRuns) ? modelRuns : [];
  const hasData = (modelStats && modelStats.length > 0) || chartRuns.length > 0;

  return (
    <div className="max-w-6xl space-y-8">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Models</h1>
          <p className="text-muted-foreground mt-1">
            How each AI model performs for your brand. Providers, keys and model selection live in
            one place: AI accounts settings.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <RangeTabs basePath={self} current={range.key} filters={filters} />
          {can(ctx.member.role, "aeo:manage-keys") ? (
            <Button asChild variant="outline" size="sm" data-testid="models-full-providers">
              <Link
                href={`/app/${orgSlug}/settings/ai-models`}
                aria-label="Manage AI accounts in settings"
              >
                Manage AI accounts →
              </Link>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Windowed coverage, with the same deltas the dashboard shows — so this
          page answers "is it getting better?", not only "what is it now?". */}
      <ErrorBoundary>
        <EngineCoverage
          models={snapshot.models}
          days={range.days}
          orgSlug={orgSlug}
          hasProviderKey={quality.hasProviderKey}
          simulatedInWindow={snapshot.simulatedInWindow}
          canRun={canRun}
        />
      </ErrorBoundary>

      {/* Data-scope context only — the config editor lives ONLY in Settings → AI accounts
         (two mounted editors could silently clobber each other's unsaved state). */}
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <span>Data below covers your {effectiveModels.length} enabled models:</span>
        {effectiveModels.map((m) => (
          <Badge key={m} variant="outline" className="text-xs">
            {m}
          </Badge>
        ))}
        <Link
          href={`/app/${orgSlug}/settings/ai-models`}
          className="underline hover:text-foreground"
        >
          Change selection
        </Link>
      </div>

      {/* Data sections */}
      <ErrorBoundary>
        <div className="space-y-6">
          <SectionHeading
            title="Visibility by model"
            description="How often each AI model mentions your brand. Tiles cover all your runs; the chart covers the most recent ones — each states its window."
          />

          <ErrorBoundary>
            <ModelsStatusSummary orgSlug={orgSlug} modelStats={modelStats} canRun={canRun} />
          </ErrorBoundary>

          <ErrorBoundary>
            {hasData ? (
              <div className="space-y-3">
                <ModelVisibilityChart
                  runs={chartRuns}
                  title={
                    chartRuns.length > 0
                      ? `Model mention rate — last ${chartRuns.length} run${
                          chartRuns.length === 1 ? "" : "s"
                        }`
                      : "Model mention rate"
                  }
                />
                {chartRuns.length > 0 && (
                  <p className="text-xs text-muted-foreground">
                    Based on your last {chartRuns.length} visibility run
                    {chartRuns.length === 1 ? "" : "s"}.{" "}
                    {canRun ? (
                      <>
                        <Link href={`/app/${orgSlug}/monitor`} className="underline">
                          Run more queries
                        </Link>{" "}
                        to improve coverage.
                      </>
                    ) : (
                      "Coverage grows as the workspace owner runs more queries."
                    )}
                  </p>
                )}
              </div>
            ) : (
              <EmptyState
                title={canRun ? "Add your first query" : "No model results yet"}
                description={
                  canRun
                    ? "Run your queries in Monitor to see which AI models mention your brand."
                    : "Model results appear here once this workspace has run checks."
                }
                action={
                  canRun ? (
                    <Button asChild size="sm">
                      <Link href={`/app/${orgSlug}/monitor`}>Go to Monitor</Link>
                    </Button>
                  ) : undefined
                }
              />
            )}
          </ErrorBoundary>
        </div>
      </ErrorBoundary>
    </div>
  );
}
