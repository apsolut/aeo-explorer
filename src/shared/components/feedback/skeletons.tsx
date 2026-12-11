import { Skeleton } from "@/shared/components/ui/skeleton";
import { cn } from "@/shared/lib/utils";

/** Stable keys for static placeholder lists (never reordered). */
function range(length: number): number[] {
  return Array.from({ length }, (_, i) => i);
}

/** Skeleton preset mirroring the DataTable layout (design-system §7 Feedback). */
export function TableSkeleton({
  rows = 5,
  columns = 4,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}) {
  return (
    <div className={cn("overflow-hidden rounded-lg border", className)} aria-busy="true">
      <div className="flex items-center gap-4 border-b bg-muted/50 px-3 py-3">
        {range(columns).map((col) => (
          <Skeleton key={`skeleton-col-${col}`} className="h-3 flex-1" aria-hidden="true" />
        ))}
      </div>
      {range(rows).map((row) => (
        <div
          key={`skeleton-row-${row}`}
          className="flex items-center gap-4 border-b px-3 py-3.5 last:border-0"
          aria-hidden="true"
        >
          {range(columns).map((col) => (
            <Skeleton key={`skeleton-cell-${col}`} className="h-3.5 flex-1" aria-hidden="true" />
          ))}
        </div>
      ))}
    </div>
  );
}

/** Skeleton preset for a KPI/card grid. */
export function CardGridSkeleton({ cards = 4, className }: { cards?: number; className?: string }) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 lg:grid-cols-4", className)} aria-busy="true">
      {range(cards).map((card) => (
        <div
          key={`skeleton-card-${card}`}
          className="space-y-3 rounded-lg border bg-card p-4 shadow-xs"
          aria-hidden="true"
        >
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-28" />
          <Skeleton className="h-3 w-full" />
        </div>
      ))}
    </div>
  );
}

/** Skeleton preset for a detail page: header + content + meta aside. */
export function DetailSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("space-y-6", className)} aria-busy="true">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
        <Skeleton className="h-8 w-24" />
      </div>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
        <div className="space-y-3">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-40 w-full" />
        </div>
        <div className="space-y-3">
          {range(4).map((line) => (
            <div key={`skeleton-line-${line}`} className="space-y-1.5" aria-hidden="true">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-4 w-32" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
