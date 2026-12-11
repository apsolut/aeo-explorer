import Link from "next/link";
import type { DashboardSnapshot } from "@/features/aeo/queries";
import { DeltaBadge } from "@/shared/components";
import { entityColor } from "@/shared/components/charts/entity-colors";
import { Badge } from "@/shared/components/ui/badge";

function BrandMark({ entityId, faviconUrl }: { entityId: string; faviconUrl: string | null }) {
  if (faviconUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={faviconUrl} alt="" className="size-4 shrink-0 rounded-sm" />;
  }
  return (
    <span
      aria-hidden="true"
      className="size-2.5 shrink-0 rounded-full"
      style={{ backgroundColor: entityColor(entityId) }}
    />
  );
}

/**
 * Ranked brands by AI-answer mentions in the window: true value-descending order,
 * identity colors, "(You)" marking via badge, honest deltas vs the previous window.
 * The single home for per-brand counts on the dashboard.
 */
export function BrandLeaderboard({
  entities,
  days,
  orgSlug,
}: {
  entities: DashboardSnapshot["entities"];
  days: number;
  orgSlug: string;
}) {
  const top = entities.slice(0, 6);
  const max = Math.max(1, ...top.map((e) => e.mentions));
  return (
    <div className="flex h-full flex-col rounded-lg border bg-card p-4 text-card-foreground">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-sm text-muted-foreground">Mentions by brand — last {days} days</p>
      </div>
      <ul className="mt-3 flex-1 space-y-3" aria-label="Brands ranked by mentions">
        {top.map((e, i) => {
          const delta =
            e.prevMentions == null
              ? null
              : {
                  text: `${e.mentions - e.prevMentions >= 0 ? "+" : ""}${e.mentions - e.prevMentions}`,
                  direction: (e.mentions - e.prevMentions > 0
                    ? "up"
                    : e.mentions - e.prevMentions < 0
                      ? "down"
                      : "flat") as "up" | "down" | "flat",
                };
          return (
            <li key={e.entityId} className="space-y-1">
              <div className="flex items-center gap-2 text-sm">
                <span className="w-4 text-right text-xs text-muted-foreground tabular-nums">
                  {i + 1}
                </span>
                <BrandMark entityId={e.entityId} faviconUrl={e.faviconUrl} />
                <span className="min-w-0 flex-1 break-words font-medium">{e.label}</span>
                {e.isOwned ? (
                  <Badge className="border-transparent bg-coral-soft px-2 py-0 text-xs text-primary">
                    You
                  </Badge>
                ) : null}
                <span className="tabular-nums text-muted-foreground">{e.mentions}</span>
                <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">
                  {e.share}%
                </span>
                {delta ? (
                  <DeltaBadge {...delta} />
                ) : (
                  <span className="text-xs text-muted-foreground/70">no prior</span>
                )}
              </div>
              <div className="ml-6 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.round((e.mentions / max) * 100)}%`,
                    backgroundColor: entityColor(e.entityId),
                  }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 border-t pt-2 text-xs">
        <Link
          href={`/app/${orgSlug}/competitors`}
          className="font-medium text-primary hover:underline"
        >
          All competitors →
        </Link>
      </div>
    </div>
  );
}
