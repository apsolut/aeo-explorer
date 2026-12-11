"use client";

import type { ColumnDef } from "@tanstack/react-table";
import Link from "next/link";
import type { BrandRow } from "@/features/aeo/report-queries";
import { DataTable, DeltaBadge, RelativeTime } from "@/shared/components";
import { entityColor } from "@/shared/components/charts/entity-colors";
import { Badge } from "@/shared/components/ui/badge";
import type { BrandVoiceCopy } from "@/features/aeo/lib/brand-voice";

function BrandMark({ entityId, faviconUrl }: { entityId: string; faviconUrl: string | null }) {
  if (faviconUrl) {
    // Remote favicons from arbitrary competitor domains — not app assets, so
    // next/image would need every host allow-listed for no benefit at 16px.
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
 * The full brand table — every entity with mentions in the window, sortable on
 * any column. The overview's BrandLeaderboard caps at six by design; a
 * drill-down that also capped at six was the reason this page felt empty.
 */
export function BrandTable({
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
  /** Workspace wording for the tracked brand. */
  voice: BrandVoiceCopy;
}) {
  const base = `/app/${orgSlug}`;

  const columns: ColumnDef<BrandRow, unknown>[] = [
    {
      accessorKey: "label",
      header: "Brand",
      cell: ({ row }) => {
        const r = row.original;
        return (
          <div className="flex items-center gap-2">
            <BrandMark entityId={r.entityId} faviconUrl={r.faviconUrl} />
            <Link
              href={`${base}/citations?entity=${encodeURIComponent(r.entityId)}&range=${rangeKey}`}
              className="font-medium hover:underline"
            >
              {r.label}
            </Link>
            {r.isOwned ? (
              <Badge variant="secondary" className="px-1.5 py-0 text-xs">
                {voice.badge}
              </Badge>
            ) : null}
          </div>
        );
      },
    },
    {
      accessorKey: "mentions",
      header: "Mentions",
      cell: ({ row }) => <span className="tabular-nums">{row.original.mentions}</span>,
    },
    {
      accessorKey: "share",
      header: "Share",
      cell: ({ row }) => <span className="tabular-nums">{row.original.share}%</span>,
    },
    {
      accessorKey: "change",
      header: `Change vs prev ${days}d`,
      cell: ({ row }) => {
        const c = row.original.change;
        if (c == null) {
          return <span className="text-xs text-muted-foreground/70">no prior</span>;
        }
        return (
          <DeltaBadge
            text={`${c >= 0 ? "+" : ""}${c}`}
            direction={c > 0 ? "up" : c < 0 ? "down" : "flat"}
          />
        );
      },
    },
    {
      accessorKey: "models",
      header: "Engines",
      cell: ({ row }) => <span className="tabular-nums">{row.original.models}</span>,
    },
    {
      accessorKey: "queries",
      header: "Prompts",
      cell: ({ row }) => <span className="tabular-nums">{row.original.queries}</span>,
    },
    {
      accessorKey: "lastSeen",
      header: "Last seen",
      cell: ({ row }) => {
        const d = row.original.lastSeen;
        return d ? (
          <span className="text-muted-foreground">
            <RelativeTime date={d} />
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    },
    {
      accessorKey: "firstSeen",
      header: "First seen",
      cell: ({ row }) => {
        const d = row.original.firstSeen;
        return d ? (
          <span className="text-muted-foreground">
            <RelativeTime date={d} />
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        );
      },
    },
  ];

  return (
    <DataTable
      columns={columns}
      data={rows}
      searchPlaceholder="Filter brands…"
      pageSize={15}
      empty={
        <p className="py-8 text-center text-sm text-muted-foreground">
          No brand mentions in the last {days} days.
        </p>
      }
    />
  );
}
