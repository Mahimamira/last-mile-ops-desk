"use client"
// COD reconciliation: upload a courier remittance file, see every line matched (or not) against our COD orders.
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useState } from "react"
import { toast } from "sonner"
import { DataTable, type Col } from "@/components/desk/data-table"
import { Kpi, Mono, StatusBadge } from "@/components/desk/ui"
import { FileSource } from "@/components/desk/upload-view"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api } from "@/lib/client"
import { dateTime, inr } from "@/lib/format"

type Run = {
  id: string; filename: string; uploaded_at: string; uploaded_by: string; lines: number; matched: number; short_paid: number
  excess_paid: number; not_remitted: number; unknown: number; expected_total: number; remitted_total: number
}
type Line = { id: number; run_id: string; awb: string | null; order_id: string | null; courier: string; expected: number; remitted: number; status: string; ticket_id: string | null }

export function ReconView({ runs, run, lines }: { runs: Run[]; run: Run | null; lines: Line[] }) {
  const router = useRouter()
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState("gaps")

  async function upload() {
    if (!file) return
    const form = new FormData()
    form.append("file", file)
    setBusy(true)
    const r = await api<{ run_id: string; ticket_ids: string[]; summary: { matched: number; lines: number } }>("/api/reconciliation", { method: "POST", body: form })
    setBusy(false)
    if (!r) return
    toast.success(`${r.run_id}: ${r.summary.matched} of ${r.summary.lines} lines matched`, { description: `${r.ticket_ids.length} new tickets for the gaps.` })
    setFile(null)
    router.push(`/reconciliation?run=${r.run_id}`)
    router.refresh()
  }

  const shown = lines.filter((l) => status === "all" || (status === "gaps" ? l.status !== "Matched" : l.status === status))
  const columns = useMemo<Col<Line>[]>(() => [
    { accessorKey: "awb", header: "AWB", cell: ({ row }) => <Mono>{row.original.awb ?? "–"}</Mono> },
    { accessorKey: "order_id", header: "Order", cell: ({ row }) => row.original.order_id
      ? <Link className="text-primary hover:underline" href={`/orders?order=${row.original.order_id}`}>{row.original.order_id}</Link>
      : <span className="text-muted-foreground">not ours</span> },
    { accessorKey: "courier", header: "Courier" },
    { accessorKey: "expected", header: "Collected", cell: ({ row }) => <span className="tabular-nums">{inr(row.original.expected, 2)}</span> },
    { accessorKey: "remitted", header: "Paid to us", cell: ({ row }) => <span className="tabular-nums">{inr(row.original.remitted, 2)}</span> },
    { id: "gap", accessorFn: (l) => l.remitted - l.expected, header: "Difference",
      cell: ({ row }) => { const g = row.original.remitted - row.original.expected
        return <span className={`tabular-nums ${Math.abs(g) > 1 ? "font-medium text-destructive" : "text-muted-foreground"}`}>{g > 0 ? "+" : ""}{inr(g, 2)}</span> } },
    { accessorKey: "status", header: "Result", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "ticket_id", header: "Ticket", cell: ({ row }) => row.original.ticket_id
      ? <Link className="text-primary hover:underline" href={`/queue?ticket=${row.original.ticket_id}`}>{row.original.ticket_id}</Link> : "–" },
  ], [])

  const gap = run ? run.expected_total - run.remitted_total : 0
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>Upload a remittance file</CardTitle>
          <CardDescription>Columns: <Mono>remittance_date, courier, awb, cod_amount, utr</Mono>. Today&apos;s sample has a few deliberate gaps of each kind.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <FileSource file={file} setFile={setFile} sampleUrl="/api/samples/remittance.csv" sampleLabel="sample remittance" testPrefix="recon" />
          <Button onClick={upload} disabled={!file || busy} data-testid="run-recon">{busy ? "Matching…" : "Match against our orders"}</Button>
        </CardContent>
      </Card>

      {run && (
        <>
          <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4" data-testid="recon-summary">
            <Kpi testId="recon-expected" label="Cash collected by couriers" value={inr(run.expected_total)} line={`${run.lines} lines in ${run.filename}`} hint={`${run.id} · ${dateTime(run.uploaded_at)} · ${run.uploaded_by}`} />
            <Kpi testId="recon-remitted" label="Paid to us" value={inr(run.remitted_total)} badge={`${run.matched} matched`} badgeTone="good" />
            <Kpi testId="recon-gap" label="Gap" value={inr(gap)} badge={gap > 1 ? "owed to us" : gap < -1 ? "overpaid" : "settled"} badgeTone={Math.abs(gap) > 1 ? "bad" : "good"} line="Collected minus paid" />
            <Kpi testId="recon-issues" label="Lines with a problem" value={run.short_paid + run.excess_paid + run.not_remitted + run.unknown}
              line={`${run.short_paid} short, ${run.excess_paid} over, ${run.not_remitted} unpaid, ${run.unknown} unknown`} hint="Each becomes a RECON ticket" />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Line by line: {run.id}</CardTitle>
              <CardDescription>&quot;Not remitted&quot; lines are COD orders delivered more than {2} days ago that are missing from the file.</CardDescription>
            </CardHeader>
            <CardContent>
              <DataTable key={`${run.id}-${status}`} columns={columns} data={shown} testId="recon-lines" rowTestId={(l) => `recon-line-${l.id}`} searchPlaceholder="Search AWB or order…"
                toolbar={
                  <Select value={status} onValueChange={setStatus}>
                    <SelectTrigger className="w-44" data-testid="recon-filter"><SelectValue>{status === "gaps" ? "Only problems" : status === "all" ? "All lines" : status}</SelectValue></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="gaps">Only problems</SelectItem>
                      <SelectItem value="all">All lines</SelectItem>
                      {["Matched", "Short paid", "Excess paid", "Not remitted", "Unknown AWB", "Duplicate"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                    </SelectContent>
                  </Select>
                } />
            </CardContent>
          </Card>
        </>
      )}

      <Card>
        <CardHeader><CardTitle>Past remittance files</CardTitle><CardDescription>Click one to see its lines.</CardDescription></CardHeader>
        <CardContent>
          <Table data-testid="recon-runs">
            <TableHeader><TableRow><TableHead>Run</TableHead><TableHead>File</TableHead><TableHead>Uploaded</TableHead><TableHead className="text-right">Lines</TableHead><TableHead className="text-right">Matched</TableHead><TableHead className="text-right">Problems</TableHead><TableHead className="text-right">Gap</TableHead></TableRow></TableHeader>
            <TableBody>
              {runs.map((r) => (
                <TableRow key={r.id} className={r.id === run?.id ? "bg-primary/5" : ""}>
                  <TableCell><Link className="font-medium text-primary hover:underline" href={`/reconciliation?run=${r.id}`}>{r.id}</Link></TableCell>
                  <TableCell className="max-w-[14rem] truncate">{r.filename}</TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(r.uploaded_at)} · {r.uploaded_by}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.lines}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.matched}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.short_paid + r.excess_paid + r.not_remitted + r.unknown}</TableCell>
                  <TableCell className="text-right tabular-nums">{inr(r.expected_total - r.remitted_total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
