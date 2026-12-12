import Link from "next/link";
import { QuestionsTable } from "@/features/aeo/components/dashboard/query-leaderboard";
import { RangeTabs } from "@/features/aeo/components/dashboard/range-tabs";
import { QueryMonitorPanel } from "@/features/aeo/components/query-monitor-panel";
import { resolveDashboardRange } from "@/features/aeo/lib/constants";
import { entityTermsOf } from "@/features/aeo/lib/mention-context";
import {
  getAeoAiConfig,
  getMonitorOverview,
  getQueryLeaderboard,
  listAeoCompetitors,
} from "@/features/aeo/queries";
import { readDefaultScanCadence } from "@/features/aeo/scan-schedule";
import { db } from "@/lib/db/client";
import { workspaceCapabilities } from "@/features/aeo/lib/capabilities";
import { getAppContext } from "@/lib/tenancy";
import { EmptyState, ErrorBoundary, PageHeader, SectionHeading } from "@/shared/components";
import { Button } from "@/shared/components/ui/button";

export default async function MonitorPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ range?: string }>;
}) {
  const [{ orgSlug }, sp] = await Promise.all([params, searchParams]);
  const range = resolveDashboardRange(sp?.range);
  const ctx = await getAppContext(orgSlug);
  const { canRun } = workspaceCapabilities(ctx);
  const base = `/app/${orgSlug}`;
  const overview = await getMonitorOverview(ctx).catch(() => null);
  // Workspace default answer style seeds the run controls (non-secret field).
  const aiCfg = await getAeoAiConfig(ctx).catch(() => null);
  // Tracked brands drive highlighting in the answer peek.
  const comps = await listAeoCompetitors(ctx).catch(() => []);
  const board = await getQueryLeaderboard(ctx, range.days, 100).catch(() => ({
    rows: [],
    totalQueries: 0,
  }));

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Questions"
        description="The questions your buyers ask AI assistants, how often the answers name you, and your chance to win each one."
        actions={<RangeTabs basePath={`${base}/monitor`} current={range.key} />}
      />

      <ErrorBoundary>
        {board.rows.length > 0 ? (
          <section className="flex flex-col gap-3" aria-label="All questions">
            <SectionHeading
              title={`${board.totalQueries} ${board.totalQueries === 1 ? "question" : "questions"}`}
              description={
                overview
                  ? `${overview.recentRuns} checks recently · last ${range.days} days shown`
                  : `Last ${range.days} days`
              }
            />
            <QuestionsTable rows={board.rows} rangeKey={range.key} orgSlug={orgSlug} />
          </section>
        ) : (
          <EmptyState
            title={canRun ? "Add the first question your buyers ask" : "No questions yet"}
            description={
              canRun
                ? "For example “best BI tool for a small finance team”. We ask every AI engine and show who they recommend."
                : "This workspace is read-only for you. Questions appear here once an owner or admin adds them."
            }
            action={
              canRun ? (
                <Button asChild size="sm">
                  <Link href="#manage-questions">Add a question</Link>
                </Button>
              ) : undefined
            }
          />
        )}
      </ErrorBoundary>

      <section id="manage-questions" className="flex scroll-mt-24 flex-col gap-3">
        <SectionHeading
          title={canRun ? "Run and edit questions" : "Questions and answers"}
          description={
            canRun
              ? "Add a question, run a check now, or read what each engine answered."
              : "Read what each engine answered. Only owners and admins can add questions or run checks."
          }
        />
        <ErrorBoundary>
          <QueryMonitorPanel
            orgSlug={orgSlug}
            canRun={canRun}
            workspaceDefaultCadence={
              await readDefaultScanCadence(db, ctx.org.id).catch(() => "weekly" as const)
            }
            initialAnswerStyle={aiCfg?.defaultAnswerStyle ?? undefined}
            entities={entityTermsOf(comps)}
          />
        </ErrorBoundary>
      </section>
    </div>
  );
}
