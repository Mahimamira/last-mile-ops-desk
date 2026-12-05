"use client"
// Seller file upload: pick a CSV (or today's sample), dry-run the 12 checks, then save.
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useMemo, useRef, useState } from "react"
import { CheckCircle2Icon, DownloadIcon, FileSpreadsheetIcon, SparklesIcon, UploadIcon } from "lucide-react"
import { toast } from "sonner"
import { DataTable, type Col } from "@/components/desk/data-table"
import { Kpi, Mono, Pill } from "@/components/desk/ui"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api } from "@/lib/client"
import { dateTime } from "@/lib/format"
import type { BatchReport, RowResult } from "@/lib/validation"

type Rule = { code: string; name: string; why: string }
type Batch = { id: string; filename: string; uploaded_at: string; uploaded_by: string; total: number; valid: number; invalid: number; auto_fixed: number; by_rule: Record<string, number> }
type Result = { committed: boolean; batch_id: string | null; report: BatchReport; ticket_ids: string[] }

/** Choose a local CSV or load today's generated sample. Shared with the COD reconciliation page. */
export function FileSource({ file, setFile, sampleUrl, sampleLabel, testPrefix }: {
  file: File | null; setFile: (f: File | null) => void; sampleUrl: string; sampleLabel: string; testPrefix: string
}) {
  const input = useRef<HTMLInputElement>(null)
  const [loading, setLoading] = useState(false)
  async function loadSample() {
    setLoading(true)
    const res = await fetch(sampleUrl)
    setLoading(false)
    if (!res.ok) return toast.error("Could not load the sample file")
    const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "sample.csv"
    setFile(new File([await res.text()], name, { type: "text/csv" }))
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" asChild><a href={sampleUrl} data-testid={`${testPrefix}-download-sample`}><DownloadIcon /> Download {sampleLabel}</a></Button>
      <Button variant="outline" onClick={() => input.current?.click()}><UploadIcon /> Choose CSV…</Button>
      <input ref={input} type="file" accept=".csv,text/csv" className="sr-only" data-testid={`${testPrefix}-file-input`}
        onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
      <Button variant="secondary" onClick={loadSample} disabled={loading} data-testid={`${testPrefix}-use-sample`}><SparklesIcon /> Use today&apos;s sample</Button>
      {file && (
        <span className="flex items-center gap-1.5 text-sm text-muted-foreground" data-testid={`${testPrefix}-file-name`}>
          <FileSpreadsheetIcon className="size-4" /> {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
        </span>
      )}
    </div>
  )
}

export function UploadView({ batches, rules, columns }: { batches: Batch[]; rules: Rule[]; columns: string[] }) {
  const router = useRouter()
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<Result | null>(null)
  const ruleName = (code: string) => rules.find((r) => r.code === code)?.name ?? code

  async function send(commit: boolean) {
    if (!file) return
    const form = new FormData()
    form.append("file", file)
    setBusy(true)
    const r = await api<Result>(`/api/batches${commit ? "?commit=1" : ""}`, { method: "POST", body: form })
    setBusy(false)
    if (!r) return
    setResult(r)
    if (commit) {
      toast.success(`${r.batch_id} saved`, { description: `${r.report.valid} orders accepted, ${r.ticket_ids.length} tickets raised.` })
      router.refresh()
    }
  }

  const rowCols = useMemo<Col<RowResult>[]>(() => [
    { accessorKey: "row", header: "Row", cell: ({ row }) => <span className="tabular-nums">{row.original.row}</span> },
    { id: "order", accessorFn: (r) => r.raw.order_id ?? "", header: "Order ID", cell: ({ row }) => <Mono>{row.original.raw.order_id || "(empty)"}</Mono> },
    { id: "result", accessorFn: (r) => (r.errors.length ? "Held" : "Accepted"), header: "Result",
      cell: ({ row }) => row.original.errors.length ? <Pill tone="bad">Held</Pill> : <Pill tone="good">Accepted</Pill> },
    { id: "problems", accessorFn: (r) => r.errors.map((e) => `${e.code} ${e.message}`).join(" "), header: "What is wrong",
      cell: ({ row }) => row.original.errors.length
        ? <div className="flex max-w-[28rem] flex-col gap-0.5 whitespace-normal">{row.original.errors.map((e, i) => <span key={i}><b>{e.code}</b> {e.message}</span>)}</div>
        : <span className="text-muted-foreground">–</span> },
    { id: "fixes", accessorFn: (r) => r.fixes.map((f) => `${f.field} ${f.from} ${f.to}`).join(" "), header: "Fixed automatically",
      cell: ({ row }) => row.original.fixes.length
        ? <div className="flex max-w-[22rem] flex-col gap-0.5 text-xs">{row.original.fixes.map((f, i) => <span key={i}>{f.field}: <Mono>{f.from}</Mono> → <Mono>{f.to}</Mono></span>)}</div>
        : <span className="text-muted-foreground">–</span> },
  ], [])

  const rep = result?.report
  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>1. Pick the file</CardTitle>
          <CardDescription>
            Expected columns: <Mono>{columns.join(", ")}</Mono>. Today&apos;s sample has realistic messy rows plus one broken row for each rule.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <FileSource file={file} setFile={(f) => { setFile(f); setResult(null) }} sampleUrl="/api/samples/orders-batch.csv" sampleLabel="sample file" testPrefix="batch" />
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => send(false)} disabled={!file || busy} data-testid="check-file">2. Check the file (nothing is saved)</Button>
            {rep && !result?.committed && (
              <Button variant="outline" onClick={() => send(true)} disabled={busy} data-testid="commit-file">
                3. Save: accept {rep.valid} orders, raise {rep.invalid} tickets
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      {result?.committed && (
        <Alert data-testid="commit-result">
          <CheckCircle2Icon />
          <AlertTitle>{result.batch_id} saved</AlertTitle>
          <AlertDescription>
            {rep!.valid} orders were added. {result.ticket_ids.length} rows were held and became tickets
            ({result.ticket_ids.slice(0, 4).join(", ")}{result.ticket_ids.length > 4 ? "…" : ""}).{" "}
            <Link className="font-medium text-primary underline" href="/queue?type=VALIDATION">Open them in the work queue</Link>.
          </AlertDescription>
        </Alert>
      )}

      {rep && (
        <>
          <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4" data-testid="batch-report">
            <Kpi testId="rep-total" label="Rows in file" value={rep.total} />
            <Kpi testId="rep-valid" label="Accepted" value={rep.valid} badge="ready to ship" badgeTone="good" />
            <Kpi testId="rep-invalid" label="Held back" value={rep.invalid} badge="become tickets" badgeTone={rep.invalid ? "bad" : "good"} />
            <Kpi testId="rep-fixed" label="Fixed automatically" value={rep.autoFixed} badge="spelling, dates, ₹" />
          </div>
          <Card>
            <CardHeader>
              <CardTitle>Why rows were held</CardTitle>
              <CardDescription>One row can break more than one rule. The ticket is raised for its first problem and lists all of them.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table data-testid="by-rule-table">
                <TableHeader><TableRow><TableHead>Rule</TableHead><TableHead>Name</TableHead><TableHead>Why it matters</TableHead><TableHead className="text-right">Rows</TableHead></TableRow></TableHeader>
                <TableBody>
                  {Object.entries(rep.byRule).sort().map(([code, n]) => (
                    <TableRow key={code}>
                      <TableCell className="font-medium">{code}</TableCell>
                      <TableCell>{ruleName(code)}</TableCell>
                      <TableCell className="max-w-[30rem] whitespace-normal text-muted-foreground">{rules.find((r) => r.code === code)?.why}</TableCell>
                      <TableCell className="text-right tabular-nums">{n}</TableCell>
                    </TableRow>
                  ))}
                  {Object.keys(rep.byRule).length === 0 && <TableRow><TableCell colSpan={4} className="text-center text-muted-foreground">Every row passed.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Row by row</CardTitle><CardDescription>Row numbers count from the first data row, as in Excel minus the header.</CardDescription></CardHeader>
            <CardContent>
              <DataTable columns={rowCols} data={rep.rows} pageSize={20} testId="rows-table" rowTestId={(r) => `batch-row-${r.row}`} searchPlaceholder="Search rows…" />
            </CardContent>
          </Card>
        </>
      )}

      <div className="grid grid-cols-1 gap-4 @5xl/main:grid-cols-5">
        <Card className="@5xl/main:col-span-3">
          <CardHeader>
            <CardTitle>Files uploaded so far</CardTitle>
            <CardDescription>Each saved file is kept with who uploaded it and what happened to its rows.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table data-testid="batches-table">
              <TableHeader><TableRow><TableHead>Batch</TableHead><TableHead>File</TableHead><TableHead>Uploaded</TableHead><TableHead className="text-right">Rows</TableHead><TableHead className="text-right">Held</TableHead><TableHead className="text-right">Fixed</TableHead></TableRow></TableHeader>
              <TableBody>
                {batches.map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-medium">{b.id}</TableCell>
                    <TableCell className="max-w-[14rem] truncate">{b.filename}</TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{dateTime(b.uploaded_at)} · {b.uploaded_by}</TableCell>
                    <TableCell className="text-right tabular-nums">{b.total}</TableCell>
                    <TableCell className="text-right tabular-nums">{b.invalid}</TableCell>
                    <TableCell className="text-right tabular-nums">{b.auto_fixed}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card className="@5xl/main:col-span-2">
          <CardHeader><CardTitle>The 12 rules</CardTitle><CardAction><Pill tone="lavender">R01–R12</Pill></CardAction></CardHeader>
          <CardContent>
            <ul className="space-y-2 text-sm">
              {rules.map((r) => (
                <li key={r.code}><b>{r.code}</b> {r.name}. <span className="text-muted-foreground">{r.why}</span></li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
