import type { Metadata } from "next"
import { Suspense } from "react"
import { DownloadIcon } from "lucide-react"
import { AuditTable } from "@/components/desk/audit-table"
import { Mono, PageIntro, PageSkeleton } from "@/components/desk/ui"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { openTicketsReport } from "@/lib/metrics"
import { auditLog } from "@/lib/queries"
import { database, plain } from "@/lib/server"

export const metadata: Metadata = { title: "Reports & audit" }

const REPORTS = [
  { file: "open-tickets.csv", title: "Open tickets (daily status report)", what: "Every unresolved ticket with owner, age in hours and whether it is OVERDUE, DUE SOON or ON TRACK. This is what the team lead reads at the 10 am stand-up." },
  { file: "couriers.csv", title: "Courier scorecard", what: "Shipments, on-time %, average transit days, open breaches and COD money still owed, per courier, last 14 days. Sent to courier account managers weekly." },
  { file: "audit.csv", title: "Audit trail", what: "Who did what and when: every upload, ticket action, approval and invoice check. Used when a customer or the finance team asks what happened." },
]

const API = [
  ["GET", "/api/health", "Is the service up"],
  ["GET", "/api/metrics", "All Overview numbers as JSON (?view=2025 for the history analysis)"],
  ["GET", "/api/orders?status=&courier=&late=1", "Search orders"],
  ["GET", "/api/tickets?status=open&type=SLA", "Search tickets"],
  ["PATCH", "/api/tickets/{id}", "assign, start, resolve, escalate, approve, reject"],
  ["POST", "/api/batches[?commit=1]", "Check (and save) a seller CSV"],
  ["POST", "/api/documents/{id}/verify", "Run the OCR invoice check"],
  ["POST", "/api/reconciliation", "Match a courier COD remittance file"],
  ["POST", "/api/system/sla-watch", "Raise SLA tickets for late or at-risk orders"],
]

export default function ReportsPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={3} />}>
      <Reports />
    </Suspense>
  )
}

async function Reports() {
  const db = await database()
  const open = openTicketsReport(db, new Date())
  const overdue = open.filter((t) => t.tat_state === "OVERDUE").length
  return (
    <>
      <PageIntro title="Reports and audit trail">
        The files the desk sends out, and the full record of every action. Reports are generated fresh each time you
        download them. Right now there are {open.length} open tickets, {overdue} of them overdue.
      </PageIntro>

      <div className="grid grid-cols-1 gap-4 @3xl/main:grid-cols-3">
        {REPORTS.map((r) => (
          <Card key={r.file} className="flex flex-col">
            <CardHeader><CardTitle>{r.title}</CardTitle><CardDescription className="leading-relaxed">{r.what}</CardDescription></CardHeader>
            <CardFooter className="mt-auto gap-2">
              <Button asChild size="sm"><a href={`/api/reports/${r.file}`} data-testid={`download-${r.file}`}><DownloadIcon /> {r.file}</a></Button>
              <Button asChild size="sm" variant="ghost"><a href={`/api/reports/${r.file}?format=json`} target="_blank">JSON</a></Button>
            </CardFooter>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Audit trail</CardTitle>
          <CardDescription>Latest 300 actions. Nothing in the desk can change without leaving a line here.</CardDescription>
        </CardHeader>
        <CardContent><AuditTable rows={plain(auditLog(db, { limit: 300 }))} /></CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>API</CardTitle>
          <CardDescription>
            Everything on screen also works through a JSON API, which is what the Postman collection and the Selenium tests
            in qa/ use. Act as the team lead with the header <Mono>x-actor-role: checker</Mono>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Table data-testid="api-table">
            <TableHeader><TableRow><TableHead>Method</TableHead><TableHead>Path</TableHead><TableHead>What it does</TableHead></TableRow></TableHeader>
            <TableBody>
              {API.map(([m, p, w]) => (
                <TableRow key={m + p}><TableCell className="font-medium">{m}</TableCell><TableCell><Mono>{p}</Mono></TableCell><TableCell className="text-muted-foreground">{w}</TableCell></TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </>
  )
}
