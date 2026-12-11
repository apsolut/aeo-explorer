import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { answerToMarkdown, statsFor } from "@/features/aeo/components/answer-text";
import { EngineAnswers } from "@/features/aeo/components/engine-answers";
import { QueryAdminActions } from "@/features/aeo/components/query-admin-actions";
import { PercentTrendLine } from "@/features/aeo/components/percent-trend-line";
import { RunCompare } from "@/features/aeo/components/run-compare";
import { CADENCE_LABELS } from "@/features/aeo/lib/constants";
import { entityTermsOf } from "@/features/aeo/lib/mention-context";
import { getAeoAiConfig, getQueryPerformance, listAeoCompetitors } from "@/features/aeo/queries";
import { RunQueryButton } from "@/features/aeo/components/run-query-button";
import { readDefaultScanCadence } from "@/features/aeo/scan-schedule";
import { db } from "@/lib/db/client";
import { can, getAppContext } from "@/lib/tenancy";
import { CopyButton } from "@/shared/components/data-display/copy-button";
import {
  ChartFrame,
  ErrorBoundary,
  KpiCard,
  RelativeTime,
  SectionHeading,
  StatusBadge,
  TrendLine,
} from "@/shared/components";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/components/ui/tabs";
import { engineName } from "@/features/aeo/lib/engine-names";

const RANGES = [
  { key: "24h", label: "24h", days: 1 },
  { key: "7d", label: "7 days", days: 7 },
  { key: "30d", label: "30 days", days: 30 },
  { key: "90d", label: "90 days", days: 90 },
  { key: "12m", label: "12 months", days: 365 },
  { key: "all", label: "All time", days: 0 },
] as const;

const DEFAULT_RANGE = RANGES[2]; // 30 days

/**
 * Per-query performance detail (/monitor/[queryId]?range=…).
 * Answers "how did query ABC perform today / this month / last year": visibility trend,
 * owned-vs-total citations per day, per-model mention rates, and the raw run history —
 * all real from aeo_visibility_runs / aeo_citations / aeo_llm_responses via getQueryPerformance.
 */
export default async function QueryPerformancePage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string; queryId: string }>;
  searchParams: Promise<{ range?: string; run?: string }>;
}) {
  const [{ orgSlug, queryId }, { range: rangeParam, run: runParam }] = await Promise.all([
    params,
    searchParams,
  ]);
  const range = RANGES.find((r) => r.key === rangeParam) ?? DEFAULT_RANGE;
  const ctx = await getAppContext(orgSlug);
  const [perf, aiCfg, comps] = await Promise.all([
    getQueryPerformance(ctx, queryId, range.days).catch(() => null),
    getAeoAiConfig(ctx).catch(() => null),
    listAeoCompetitors(ctx).catch(() => []),
  ]);
  if (!perf) notFound();
  // Tracked-brand terms drive highlighting/chips; empty list degrades to plain text.
  const entities = entityTermsOf(comps);

  // 24h: day buckets collapse to a single point, so chart per-run instead (time-of-day x labels).
  const visibilityData =
    range.days === 1
      ? [...perf.recentRuns].reverse().map((r) => ({
          date: r.completedAt
            ? new Date(r.completedAt * 1000).toLocaleTimeString("en-US", {
                hour: "2-digit",
                minute: "2-digit",
                hour12: false,
              })
            : "—",
          visibility: r.avgVisibility ?? 0,
        }))
      : perf.daily.map((d) => ({ date: d.date, visibility: d.visibility }));

  const emptyMsg = {
    message: `No runs in the last ${range.label === "All time" ? "— ever" : range.label}. Run this query from /monitor to generate data.`,
  };

  return (
    <div className="max-w-6xl space-y-6">
      <ErrorBoundary>
        <SectionHeading
          title="Query performance"
          description={perf.query.prompt}
          action={
            <div className="flex flex-wrap items-center gap-2">
              {/* Hidden for members: aeo:run is owner/admin, and a button that
                  always errors is worse than no button. */}
              {can(ctx.member.role, "aeo:run") ? (
                <>
                  <RunQueryButton
                    initialStyle={aiCfg?.defaultAnswerStyle ?? undefined}
                    orgSlug={orgSlug}
                    queryId={perf.query.id}
                    isActive={perf.query.isActive}
                  />
                  <QueryAdminActions
                    orgSlug={orgSlug}
                    query={{
                      id: perf.query.id,
                      prompt: perf.query.prompt,
                      topic: perf.query.topic,
                      cadence: perf.query.cadence,
                      isActive: perf.query.isActive,
                    }}
                    workspaceDefaultCadence={
                      await readDefaultScanCadence(db, ctx.org.id).catch(() => "weekly" as const)
                    }
                  />
                </>
              ) : null}
              <Button asChild size="sm" variant="outline">
                <Link href={`/app/${orgSlug}/monitor`} aria-label="Back to monitor">
                  ← Back to monitor
                </Link>
              </Button>
            </div>
          }
        />
        <div className="flex flex-wrap items-center gap-2">
          {perf.query.topic && <Badge variant="outline">{perf.query.topic}</Badge>}
          <StatusBadge status={perf.query.isActive ? "info" : "muted"}>
            {perf.query.isActive ? "ACTIVE" : "PAUSED"}
          </StatusBadge>
          <span className="text-xs text-muted-foreground">
            {CADENCE_LABELS[perf.query.cadence as keyof typeof CADENCE_LABELS] ??
              `cadence: ${perf.query.cadence}`}
          </span>
        </div>
      </ErrorBoundary>

      <ErrorBoundary>
        <div className="flex flex-wrap gap-1" aria-label="Time range">
          {RANGES.map((r) => (
            <Button
              key={r.key}
              asChild
              size="sm"
              variant={r.key === range.key ? "default" : "outline"}
              data-testid={`query-range-${r.key}`}
            >
              <Link href={`/app/${orgSlug}/monitor/${queryId}?range=${r.key}`}>{r.label}</Link>
            </Button>
          ))}
        </div>
      </ErrorBoundary>

      <ErrorBoundary>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <KpiCard label={`Runs (${range.label})`} value={String(perf.summary.runs)} />
          <KpiCard
            label="Avg visibility"
            value={perf.summary.avgVisibility != null ? `${perf.summary.avgVisibility}%` : "—"}
          />
          <KpiCard
            label="Owned / total citations"
            value={`${perf.summary.ownedCitations}/${perf.summary.totalCitations}`}
          />
          <KpiCard
            label="Last run"
            value={
              perf.summary.lastRunAt
                ? new Date(perf.summary.lastRunAt * 1000).toLocaleString("en-US", {
                    month: "short",
                    day: "numeric",
                    hour: "2-digit",
                    minute: "2-digit",
                  })
                : "—"
            }
          />
        </div>
      </ErrorBoundary>

      {/* The page had grown into one long scroll of unrelated jobs; tabs split
          it by task — read the numbers, read the answers, diff two runs.
          A ?run= deep link is about a specific run's answers, so it lands
          on the Answers tab. */}
      <Tabs defaultValue={runParam ? "answers" : "performance"} className="space-y-4">
        <TabsList>
          <TabsTrigger value="performance">Performance</TabsTrigger>
          <TabsTrigger value="answers">Answers</TabsTrigger>
          <TabsTrigger value="compare">Compare runs</TabsTrigger>
        </TabsList>

        <TabsContent value="performance" className="space-y-6">
          <ErrorBoundary>
            <div className="grid gap-4 xl:grid-cols-2">
              <ChartFrame
                title={`Visibility over time (${range.label})`}
                value={
                  perf.summary.avgVisibility != null ? `${perf.summary.avgVisibility}%` : undefined
                }
                size="lg"
                empty={visibilityData.length === 0 ? emptyMsg : false}
              >
                {visibilityData.length > 0 ? (
                  <PercentTrendLine
                    data={visibilityData}
                    series={{ key: "visibility", label: "Visibility %" }}
                  />
                ) : null}
              </ChartFrame>
              <ChartFrame
                title="Citations per day — owned vs total"
                value={String(perf.summary.totalCitations)}
                size="lg"
                empty={perf.daily.length === 0 ? emptyMsg : false}
              >
                {perf.daily.length > 0 ? (
                  <TrendLine
                    data={perf.daily}
                    series={[
                      { key: "ownedCitations", label: "Owned" },
                      { key: "totalCitations", label: "Total" },
                    ]}
                  />
                ) : null}
              </ChartFrame>
            </div>
          </ErrorBoundary>

          <ErrorBoundary>
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-2 text-sm font-medium">Per-model mention rate ({range.label})</div>
              {perf.models.length === 0 ? (
                <p className="text-sm text-muted-foreground">No model responses in this window.</p>
              ) : (
                <ul className="divide-y text-sm" role="list" aria-label="Per-model mention rates">
                  {perf.models.map((m) => (
                    <li key={m.model} className="flex items-center gap-3 py-2">
                      <span className="flex-1 break-words text-sm font-semibold">
                        {engineName(m.model)}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {m.mentions}/{m.responses} responses
                      </span>
                      <StatusBadge status={m.mentionRate >= 50 ? "success" : "muted"}>
                        {m.mentionRate}%
                      </StatusBadge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </ErrorBoundary>
        </TabsContent>

        <TabsContent value="answers" className="space-y-6">
          {/* The answers themselves. Every other panel on this page is a rate; this
          is where you read what the engines actually said — including the ones
          that named nobody, which never appear in the citation trail. */}
          <ErrorBoundary>
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium">What the engines answered</span>
                <span className="flex items-center gap-2">
                  {perf.latestAnswers[0]?.completedAt ? (
                    <span className="text-xs text-muted-foreground">
                      latest check ·{" "}
                      <RelativeTime date={new Date(perf.latestAnswers[0].completedAt * 1000)} />
                    </span>
                  ) : null}
                  {perf.latestAnswers.length > 0 ? (
                    <CopyButton
                      title="Copy all answers as markdown"
                      value={perf.latestAnswers
                        .map((a) =>
                          answerToMarkdown({
                            model: a.model,
                            text: a.text ?? "",
                            mention: a.mention,
                            stats: statsFor(a.text ?? "", entities),
                            comps,
                          }),
                        )
                        .join("\n\n---\n\n")}
                    />
                  ) : null}
                </span>
              </div>
              {perf.latestAnswers.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No answers recorded yet — run a check to see what each engine says.
                </p>
              ) : (
                <EngineAnswers
                  answers={perf.latestAnswers}
                  ariaLabel="Engine answers from the latest check"
                  entities={entities}
                  comps={comps}
                />
              )}
            </div>
          </ErrorBoundary>

          <ErrorBoundary>
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-2 text-sm font-medium">
                Recent runs ({perf.recentRuns.length}
                {perf.recentRuns.length === 50 ? ", showing latest 50" : ""})
              </div>
              {perf.recentRuns.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No runs yet in this window.{" "}
                  <Link href={`/app/${orgSlug}/monitor`} className="text-primary underline">
                    Run it from /monitor →
                  </Link>
                </p>
              ) : (
                <ul className="divide-y text-sm" role="list" aria-label="Recent runs">
                  {perf.recentRuns.map((r) => {
                    const answers = perf.runAnswers[r.id] ?? [];
                    return (
                      <li key={r.id} id={`run-${r.id}`}>
                        {/* Every run expands to its full answers — history is data,
                        not a number you have to take on faith. ?run= deep-links
                        (from Activity) arrive with that run already open. */}
                        <details className="group" open={runParam === r.id || undefined}>
                          <summary className="flex cursor-pointer list-none items-center gap-3 py-2 [&::-webkit-details-marker]:hidden">
                            <ChevronRight
                              aria-hidden="true"
                              className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90"
                            />
                            <span className="flex-1 text-xs text-muted-foreground">
                              {r.completedAt ? (
                                <RelativeTime date={new Date(r.completedAt * 1000)} />
                              ) : (
                                "—"
                              )}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {answers.length > 0
                                ? `${answers.length} answers`
                                : "no answers stored"}
                            </span>
                            <span className="tabular-nums font-medium">
                              {r.avgVisibility != null ? `${r.avgVisibility}%` : "—"}
                            </span>
                          </summary>
                          {answers.length > 0 ? (
                            <div className="mb-2 ml-6 rounded-md border bg-background/60 px-3">
                              <EngineAnswers
                                answers={answers}
                                ariaLabel={`Engine answers for this run`}
                                entities={entities}
                                comps={comps}
                              />
                            </div>
                          ) : (
                            <p className="mb-2 ml-6 text-xs text-muted-foreground">
                              No answers were stored for this run.
                            </p>
                          )}
                        </details>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </ErrorBoundary>
        </TabsContent>

        <TabsContent value="compare">
          {/* Diffing runs is the actual job here — "did Gemini change its
              mind?" should be a read, not two open tabs and a memory exercise. */}
          <ErrorBoundary>
            <div className="rounded-lg border bg-card p-4">
              <div className="mb-2 text-sm font-medium">Compare runs</div>
              <RunCompare
                runs={perf.recentRuns}
                runAnswers={perf.runAnswers}
                entities={entities}
                comps={comps}
              />
            </div>
          </ErrorBoundary>
        </TabsContent>
      </Tabs>
    </div>
  );
}
