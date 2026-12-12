import Link from "next/link";
import { CompetitorsManager } from "@/features/aeo/components/competitors-manager";
import type { AeoCompetitor } from "@/features/aeo/lib/types";
import type { RankedMention, VisibilityShareRow } from "@/features/aeo/queries";
import { getBrandMentions, getVisibilityShare, listAeoCompetitors } from "@/features/aeo/queries";
import { workspaceCapabilities } from "@/features/aeo/lib/capabilities";
import { getAppContext } from "@/lib/tenancy";
import type { ComparisonDatum } from "@/shared/components";
import {
  ComparisonBars,
  EmptyState,
  ErrorBoundary,
  PageHeader,
  SectionHeading,
} from "@/shared/components";
import { Button } from "@/shared/components/ui/button";

const WINDOW_DAYS = 30;
const HALF_WINDOW_DAYS = WINDOW_DAYS / 2;
const DAY_MS = 86_400_000;

function formatDay(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export default async function CompetitorsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await getAppContext(orgSlug);
  const { canRun } = workspaceCapabilities(ctx);

  // Managed competitor records + observed mention analytics (both windows below are labeled).
  const [managedRaw, mentionsRaw, shareRaw] = await Promise.all([
    listAeoCompetitors(ctx).catch(() => []),
    getBrandMentions(ctx, WINDOW_DAYS).catch(() => []),
    getVisibilityShare(ctx, WINDOW_DAYS).catch(() => [] as VisibilityShareRow[]),
  ]);

  const managed: AeoCompetitor[] = Array.isArray(managedRaw) ? (managedRaw as AeoCompetitor[]) : [];
  const mentions: RankedMention[] = Array.isArray(mentionsRaw)
    ? (mentionsRaw as RankedMention[])
    : [];
  const share: VisibilityShareRow[] = Array.isArray(shareRaw)
    ? (shareRaw as VisibilityShareRow[])
    : [];
  const hasAnalytics = mentions.length > 0;

  // Ownership comes from the CURRENT competitor list (the record marked as your own
  // brand), not from historical citation rows — so changing "Own" takes effect here
  // immediately. Historical flags are only a fallback when no record is marked.
  const ownedManaged = managed.find((c) => c.isOwned) ?? null;
  const isYou = (m: RankedMention): boolean =>
    ownedManaged ? m.entityId === ownedManaged.entityId : !!m.isOwned;

  const you = mentions.find(isYou) ?? null;
  const competitorList = mentions.filter((m) => !isYou(m));

  const yourBrandName = ownedManaged?.name || you?.label || null;
  const yourBrandMentions = you ? Math.round(you.value) : 0;

  // Current vs previous period: two EQUAL 15-day calendar windows inside the 30-day
  // range, aligned to UTC days so the labels match exactly what is counted.
  // Days without citations count as zero, so flat data reads as flat.
  const todayUtcMs = Math.floor(Date.now() / DAY_MS) * DAY_MS;
  const currStartMs = todayUtcMs - (HALF_WINDOW_DAYS - 1) * DAY_MS;
  const prevStartMs = currStartMs - HALF_WINDOW_DAYS * DAY_MS;

  let periodComparison: ComparisonDatum[] = [];
  let prevRangeLabel = "";
  let currRangeLabel = "";
  try {
    if (hasAnalytics && share.length > 0) {
      const rowTime = (row: VisibilityShareRow) => Date.parse(`${row.date}T00:00:00Z`);
      const prevRows = share.filter((r) => {
        const t = rowTime(r);
        return Number.isFinite(t) && t >= prevStartMs && t < currStartMs;
      });
      const currRows = share.filter((r) => {
        const t = rowTime(r);
        return Number.isFinite(t) && t >= currStartMs && t <= todayUtcMs;
      });
      const totalOf = (rows: VisibilityShareRow[]) =>
        rows.reduce(
          (sum, row) =>
            sum +
            Object.keys(row)
              .filter((k) => k !== "date")
              .reduce((a, k) => a + (Number(row[k]) || 0), 0),
          0,
        );
      // Only compare when both calendar halves actually have data — otherwise a
      // half-empty window would fake growth or decline.
      if (totalOf(prevRows) > 0 && totalOf(currRows) > 0) {
        const sumFor = (rows: VisibilityShareRow[], entityId: string) =>
          rows.reduce((s, row) => s + (Number(row[entityId]) || 0), 0);
        periodComparison = competitorList.slice(0, 5).map((r) => ({
          label: r.label,
          current: Math.round(sumFor(currRows, r.entityId)),
          previous: Math.round(sumFor(prevRows, r.entityId)),
        }));
        prevRangeLabel = `${formatDay(prevStartMs)} – ${formatDay(currStartMs - DAY_MS)}`;
        currRangeLabel = `${formatDay(currStartMs)} – ${formatDay(todayUtcMs)}`;
      }
    }
  } catch {
    periodComparison = [];
  }

  const totalMentions = mentions.reduce((sum, m) => sum + m.value, 0);
  const ranked = [...mentions].sort((a, b) => b.value - a.value);
  const maxMentions = Math.max(1, ...ranked.map((m) => m.value));
  const yourRank = you ? ranked.findIndex((m) => isYou(m)) + 1 : 0;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title="Competitors"
        description="Who AI assistants recommend next to you, and who is gaining ground. Last 30 days."
      />

      {/* Who AI recommends: ranked list with tinted bar rows (DESIGN-SYSTEM.md §6.13). */}
      <ErrorBoundary>
        {hasAnalytics ? (
          <section className="flex flex-col gap-3" aria-label="Who AI recommends">
            <SectionHeading
              title="Who AI recommends"
              description={
                yourBrandName && yourRank > 0
                  ? `${yourBrandName} is number ${yourRank} of ${ranked.length} brands, named ${yourBrandMentions} ${yourBrandMentions === 1 ? "time" : "times"}.`
                  : "Mark your own company below to see where you rank."
              }
            />
            <ol className="overflow-hidden rounded-[18px] border bg-card shadow-sm">
              {ranked.map((m, i) => {
                const mine = isYou(m);
                const share = totalMentions > 0 ? Math.round((m.value / totalMentions) * 100) : 0;
                return (
                  <li
                    key={m.entityId}
                    className="relative grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-3 border-b px-5 py-3.5 last:border-b-0"
                  >
                    {/* tinted bar behind the row */}
                    <span
                      aria-hidden="true"
                      className={
                        mine
                          ? "absolute inset-y-1 left-1 rounded-xl bg-coral-soft"
                          : "absolute inset-y-1 left-1 rounded-xl bg-violet-soft"
                      }
                      style={{
                        width: `calc(${Math.max(4, (m.value / maxMentions) * 100)}% - 8px)`,
                      }}
                    />
                    <span className="relative text-sm font-bold tabular-nums text-muted-foreground">
                      {i + 1}
                    </span>
                    <span className="relative flex min-w-0 flex-wrap items-center gap-2">
                      <span className="text-sm font-bold">{m.label}</span>
                      {mine ? (
                        <span className="rounded-full bg-coral px-2 py-0.5 text-xs font-bold text-white">
                          You
                        </span>
                      ) : null}
                    </span>
                    <span className="relative flex items-baseline gap-3 text-right">
                      <span className="text-sm font-bold tabular-nums">{share}%</span>
                      <span className="hidden text-xs text-muted-foreground tabular-nums sm:inline">
                        {Math.round(m.value)} mentions
                      </span>
                    </span>
                  </li>
                );
              })}
            </ol>
          </section>
        ) : (
          <EmptyState
            title="No competitor mentions yet"
            description={
              canRun
                ? "Run a check on your questions. Every brand the AI engines name will appear here, ranked."
                : "Every brand the AI engines name will appear here, ranked, once this workspace has run checks."
            }
            action={
              canRun ? (
                <Button asChild size="sm">
                  <Link href={`/app/${orgSlug}/monitor`}>Go to questions</Link>
                </Button>
              ) : undefined
            }
          />
        )}
      </ErrorBoundary>

      {periodComparison.length > 0 ? (
        <ErrorBoundary>
          <section className="flex flex-col gap-3" aria-label="Gaining or losing ground">
            <SectionHeading
              title="Gaining or losing ground"
              description={`Mentions in ${currRangeLabel} (violet) against ${prevRangeLabel} (grey).`}
            />
            <div className="h-72 rounded-[18px] border bg-card p-4 shadow-sm sm:p-5">
              <ComparisonBars
                data={periodComparison}
                currentLabel={currRangeLabel}
                previousLabel={prevRangeLabel}
                xFormat="label"
              />
            </div>
          </section>
        </ErrorBoundary>
      ) : null}

      <section className="flex flex-col gap-3" aria-label="Companies you track">
        <SectionHeading
          title="Companies you track"
          description="Add the competitors you care about and mark your own company."
        />
        <ErrorBoundary>
          <CompetitorsManager orgSlug={orgSlug} initialCompetitors={managed} />
        </ErrorBoundary>
      </section>
    </div>
  );
}
