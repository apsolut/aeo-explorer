import Link from "next/link";
import { type AnalyticsFilters, DASHBOARD_RANGES, filterHref } from "@/features/aeo/lib/constants";

/**
 * Real time-range control (server-rendered Link pills driving ?range=).
 * Replaces the dashboard's former decorative RangePill, which looked like a
 * control but did nothing.
 *
 * `filters` carries the page's other active filters through the link. Without
 * it a range click silently wiped any ?model=/?entity= the user had set, which
 * reads as the control itself being broken.
 */
export function RangeTabs({
  basePath,
  current,
  filters,
}: {
  basePath: string;
  current: string;
  filters?: AnalyticsFilters;
}) {
  // Pill tabs (DESIGN-SYSTEM.md §6.12): one rounded track, the active pill is white with a shadow.
  return (
    <nav className="inline-flex flex-wrap gap-1 rounded-full bg-muted p-1" aria-label="Time range">
      {DASHBOARD_RANGES.map((r) => {
        const active = r.key === current;
        return (
          <Link
            key={r.key}
            href={filterHref(basePath, filters, { range: r.key })}
            aria-current={active ? "page" : undefined}
            data-testid={`dash-range-${r.key}`}
            className={
              active
                ? "rounded-full bg-card px-3.5 py-1.5 text-sm font-bold text-foreground shadow-sm focus-ring"
                : "rounded-full px-3.5 py-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground focus-ring"
            }
          >
            {r.label}
          </Link>
        );
      })}
    </nav>
  );
}
