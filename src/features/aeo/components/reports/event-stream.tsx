import {
  ActivityIcon,
  ArrowDownRightIcon,
  ArrowUpRightIcon,
  MinusCircleIcon,
  PlusCircleIcon,
} from "lucide-react";
import Link from "next/link";
import { type AnalyticsFilters, filterHref } from "@/features/aeo/lib/constants";
import type { ActivityEvent, ActivityPage } from "@/features/aeo/report-queries";
import { RelativeTime, StatusBadge } from "@/shared/components";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";

const TYPE_TABS = [
  { key: "all", label: "Everything" },
  { key: "changes", label: "Changes only" },
  { key: "gained", label: "Gained" },
  { key: "lost", label: "Lost" },
  { key: "run", label: "Checks" },
] as const;

function EventIcon({ kind }: { kind: ActivityEvent["kind"] }) {
  const common = "size-3.5 shrink-0";
  switch (kind) {
    case "gained":
      return <PlusCircleIcon className={`${common} text-good`} strokeWidth={1.75} />;
    case "lost":
      return <MinusCircleIcon className={`${common} text-bad`} strokeWidth={1.75} />;
    case "visibility_up":
      return <ArrowUpRightIcon className={`${common} text-good`} strokeWidth={1.75} />;
    case "visibility_down":
      return <ArrowDownRightIcon className={`${common} text-bad`} strokeWidth={1.75} />;
    default:
      return <ActivityIcon className={`${common} text-muted-foreground`} strokeWidth={1.75} />;
  }
}

/** The human sentence for an event — what changed, not what ran. */
function describe(e: ActivityEvent): React.ReactNode {
  switch (e.kind) {
    case "gained":
      return (
        <>
          <span className="font-medium">{e.entityLabel}</span>
          {e.isOwned ? " (you)" : ""} started appearing in answers
        </>
      );
    case "lost":
      return (
        <>
          <span className="font-medium">{e.entityLabel}</span>
          {e.isOwned ? " (you)" : ""} dropped out of answers
        </>
      );
    case "visibility_up":
    case "visibility_down":
      return (
        <>
          Visibility {e.kind === "visibility_up" ? "rose" : "fell"} to{" "}
          <span className="font-medium tabular-nums">{e.visibility}%</span>{" "}
          <span className="text-muted-foreground tabular-nums">(from {e.previousVisibility}%)</span>
        </>
      );
    default:
      return (
        <>
          Checked across{" "}
          <span className="tabular-nums">
            {e.models} {e.models === 1 ? "engine" : "engines"}
          </span>
          {e.visibility != null ? (
            <>
              {" "}
              — <span className="font-medium tabular-nums">{e.visibility}%</span> visible
            </>
          ) : null}
        </>
      );
  }
}

/**
 * The Activity feed. This page used to render a hardcoded 8 most recent runs
 * with no filter, no paging and no way through to the run — a log rather than
 * a feed. What earns a daily open is what CHANGED, so derived diffs (a brand
 * entering or leaving the answers, visibility moving) are interleaved with the
 * checks themselves and can be isolated with the type tabs.
 */
export function EventStream({
  page,
  basePath,
  filters,
  orgSlug,
  canRun,
}: {
  page: ActivityPage;
  basePath: string;
  filters: AnalyticsFilters;
  orgSlug: string;
  /** aeo:run (owner/admin). Read-only members get no "run a check" link. */
  canRun: boolean;
}) {
  const current = filters.type ?? "all";
  const totalPages = Math.max(1, Math.ceil(page.total / page.pageSize));
  const base = `/app/${orgSlug}`;

  return (
    <section className="flex flex-col gap-3" data-testid="activity-event-stream">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1" aria-label="Event type">
          {TYPE_TABS.map((t) => (
            <Button
              key={t.key}
              asChild
              size="sm"
              variant={current === t.key ? "default" : "outline"}
            >
              <Link href={filterHref(basePath, filters, { type: t.key })}>{t.label}</Link>
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground tabular-nums">
          {page.total} {page.total === 1 ? "event" : "events"}
        </p>
      </div>

      <div className="rounded-lg border bg-card text-card-foreground">
        {page.events.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            No activity of this kind in the window.
            {canRun ? (
              <>
                {" "}
                <Link href={`${base}/monitor`} className="font-medium text-primary hover:underline">
                  Run a visibility check
                </Link>
              </>
            ) : null}
          </p>
        ) : (
          <ul className="divide-y" aria-label="Activity events">
            {page.events.map((e) => (
              <li key={e.id} className="flex items-start gap-3 px-4 py-3 text-sm">
                <span className="mt-0.5">
                  <EventIcon kind={e.kind} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="leading-snug">{describe(e)}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <Link
                      // Deep-link to the exact run: the query page auto-opens
                      // that run's answers, so an event is one click from its
                      // evidence instead of a scroll hunt.
                      href={
                        e.runId
                          ? `${base}/monitor/${e.queryId}?run=${encodeURIComponent(e.runId)}`
                          : `${base}/monitor/${e.queryId}`
                      }
                      className="max-w-md break-words hover:underline"
                      title={e.prompt}
                    >
                      “{e.prompt}”
                    </Link>
                    {e.kind === "run" && e.avgLatencyMs != null ? (
                      <span className="tabular-nums">{Math.round(e.avgLatencyMs)}ms avg</span>
                    ) : null}
                    {e.simulated ? (
                      <Badge variant="outline" className="px-1.5 py-0 text-xs">
                        sample answer
                      </Badge>
                    ) : null}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {e.kind === "run" && e.visibility != null ? (
                    <StatusBadge status={e.visibility >= 50 ? "success" : "muted"}>
                      {e.visibility}%
                    </StatusBadge>
                  ) : null}
                  <span className="whitespace-nowrap text-xs text-muted-foreground">
                    <RelativeTime date={e.at} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {totalPages > 1 ? (
        <nav className="flex items-center justify-between gap-2" aria-label="Activity pages">
          <Button asChild size="sm" variant="outline" disabled={page.page <= 1}>
            <Link
              href={filterHref(basePath, filters, { page: String(Math.max(1, page.page - 1)) })}
              aria-disabled={page.page <= 1}
            >
              ← Newer
            </Link>
          </Button>
          <p className="text-xs text-muted-foreground tabular-nums">
            Page {page.page} of {totalPages}
          </p>
          <Button asChild size="sm" variant="outline" disabled={page.page >= totalPages}>
            <Link
              href={filterHref(basePath, filters, {
                page: String(Math.min(totalPages, page.page + 1)),
              })}
              aria-disabled={page.page >= totalPages}
            >
              Older →
            </Link>
          </Button>
        </nav>
      ) : null}
    </section>
  );
}
