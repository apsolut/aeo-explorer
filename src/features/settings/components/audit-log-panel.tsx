"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { DataTable, RelativeTime } from "@/shared/components";

/** Serializable projection of an audit row (built by the audit page). */
export interface AuditLogEntry {
  id: string;
  action: string;
  actor: string;
  target: string;
  /** ISO timestamp — crosses the RSC boundary as a plain string. */
  createdAt: string;
}

const columns: ColumnDef<AuditLogEntry, unknown>[] = [
  {
    accessorKey: "action",
    header: "Action",
    cell: ({ row }) => (
      <span className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-xs">
        {row.original.action}
      </span>
    ),
  },
  {
    accessorKey: "actor",
    header: "Actor",
    cell: ({ row }) => <span className="text-sm">{row.original.actor}</span>,
  },
  {
    accessorKey: "target",
    header: "Target",
    cell: ({ row }) => (
      <span className="block max-w-56 break-words text-sm text-muted-foreground">
        {row.original.target}
      </span>
    ),
  },
  {
    accessorKey: "createdAt",
    header: "When",
    cell: ({ row }) => (
      <RelativeTime date={row.original.createdAt} className="text-sm text-muted-foreground" />
    ),
  },
];

/** Thin DataTable composition over the org's audit trail (Phase 9b). */
export function AuditLogPanel({ entries }: { entries: AuditLogEntry[] }) {
  return (
    <DataTable
      columns={columns}
      data={entries}
      searchPlaceholder="Filter events…"
      pageSize={15}
      empty={
        <p className="text-center text-sm text-muted-foreground">
          No audit events yet. Member, export, and deletion activity will appear here.
        </p>
      }
    />
  );
}
