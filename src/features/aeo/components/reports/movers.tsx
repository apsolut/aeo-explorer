import { TrendingDownIcon, TrendingUpIcon } from "lucide-react";
import Link from "next/link";
import type { BrandRow } from "@/features/aeo/report-queries";
import { entityColor } from "@/shared/components/charts/entity-colors";
import { Badge } from "@/shared/components/ui/badge";
import type { BrandVoiceCopy } from "@/features/aeo/lib/brand-voice";

/**
 * Gainers and losers vs the previous window — the report both Ahrefs and
 * Semrush put front and centre, and the one this product computed
 * (prevMentions was already on every row) but never rendered anywhere.
 */
export function Movers({
  rows,
  days,
  orgSlug,
  rangeKey,
  voice,
}: {
  rows: BrandRow[];
  days: number;
  orgSlug: string;
  rangeKey: string;
  voice: BrandVoiceCopy;
}) {
  const base = `/app/${orgSlug}`;
  const moved = rows.filter((r) => r.change != null && r.change !== 0);
  const gainers = [...moved]
    .filter((r) => (r.change ?? 0) > 0)
    .sort((a, b) => (b.change ?? 0) - (a.change ?? 0))
    .slice(0, 5);
  const losers = [...moved]
    .filter((r) => (r.change ?? 0) < 0)
    .sort((a, b) => (a.change ?? 0) - (b.change ?? 0))
    .slice(0, 5);

  const hasPrior = rows.some((r) => r.change != null);

  function renderList({ items, tone }: { items: BrandRow[]; tone: "up" | "down" }) {
    const Icon = tone === "up" ? TrendingUpIcon : TrendingDownIcon;
    const colour = tone === "up" ? "text-good" : "text-bad";
    return (
      <div
        key={tone}
        className="flex h-full flex-col rounded-lg border bg-card p-4 text-card-foreground"
      >
        <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
          <Icon className={`size-3.5 ${colour}`} strokeWidth={1.75} />
          {tone === "up" ? "Gaining" : "Losing"} ground — last {days} days
        </p>
        {items.length === 0 ? (
          <p className="flex flex-1 items-center justify-center py-6 text-center text-sm text-muted-foreground">
            {hasPrior
              ? `No brand ${tone === "up" ? "gained" : "lost"} mentions this period.`
              : "No previous period to compare with yet."}
          </p>
        ) : (
          <ul className="mt-3 flex-1 space-y-2.5" aria-label={tone === "up" ? "Gainers" : "Losers"}>
            {items.map((r) => (
              <li key={r.entityId} className="flex items-center gap-2 text-sm">
                <span
                  aria-hidden="true"
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: entityColor(r.entityId) }}
                />
                <Link
                  href={`${base}/citations?entity=${encodeURIComponent(r.entityId)}&range=${rangeKey}`}
                  className="min-w-0 flex-1 break-words font-medium hover:underline"
                >
                  {r.label}
                </Link>
                {r.isOwned ? (
                  <Badge variant="secondary" className="px-1.5 py-0 text-xs">
                    {voice.badge}
                  </Badge>
                ) : null}
                <span className="tabular-nums text-muted-foreground">{r.mentions}</span>
                <span className={`w-10 text-right font-medium tabular-nums ${colour}`}>
                  {(r.change ?? 0) > 0 ? "+" : ""}
                  {r.change}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2" data-testid="visibility-movers">
      {renderList({ items: gainers, tone: "up" })}
      {renderList({ items: losers, tone: "down" })}
    </div>
  );
}
