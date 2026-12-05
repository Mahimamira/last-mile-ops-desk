"use client"
// Audit trail table for the Reports page.
import { useMemo } from "react"
import { DataTable, type Col } from "@/components/desk/data-table"
import { Mono } from "@/components/desk/ui"
import { dateTime } from "@/lib/format"

type Row = { id: number; at: string; actor: string; action: string; entity: string; entity_id: string; detail: string }

export function AuditTable({ rows }: { rows: Row[] }) {
  const columns = useMemo<Col<Row>[]>(() => [
    { accessorKey: "at", header: "When (IST)", cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground">{dateTime(row.original.at)}</span> },
    { accessorKey: "actor", header: "Who", cell: ({ row }) => <span className="whitespace-nowrap">{row.original.actor}</span> },
    { accessorKey: "action", header: "Action", cell: ({ row }) => <Mono>{row.original.action}</Mono> },
    { accessorKey: "entity_id", header: "On", cell: ({ row }) => <span className="whitespace-nowrap font-medium">{row.original.entity_id}</span> },
    { accessorKey: "detail", header: "Detail", cell: ({ row }) => <div className="max-w-[34rem] truncate text-muted-foreground" title={row.original.detail}>{row.original.detail || "–"}</div> },
  ], [])
  return <DataTable columns={columns} data={rows} pageSize={20} testId="audit-table" searchPlaceholder="Search person, action or ID…" />
}
