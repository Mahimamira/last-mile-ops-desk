import Link from "next/link"
import { Suspense } from "react"
import { ArrowRightIcon } from "lucide-react"
import { OrderFlowChart, TicketFlowChart } from "@/components/desk/charts"
import { Kpi, PageIntro, PageSkeleton, Pill, PriorityBadge, StatusBadge } from "@/components/desk/ui"
import { Button } from "@/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { dateTime, dueText, inr, num, pctText } from "@/lib/format"
import { overview } from "@/lib/metrics"
import { RULES } from "@/lib/reference"
import { liveDatabase } from "@/lib/server"

export default function OverviewPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={8} />}>
      <Overview />
    </Suspense>
  )
}

const TYPE_LABEL: Record<string, string> = {
  SLA: "Delivery promise (SLA)", VALIDATION: "Bad rows in seller files", DOCUMENT: "Invoice mismatch", RECON: "COD money gaps",
}

async function Overview() {
  const db = await liveDatabase()
  const now = new Date()
  const o = overview(db, now)
  const k = o.kpis
  const nowIso = now.toISOString()

  return (
    <>
      <PageIntro
        title="Today at the desk"
        actions={<Button asChild><Link href="/queue">Open work queue <ArrowRightIcon /></Link></Button>}
      >
        One screen for the order back-office of an online seller: are deliveries on time, which problems are open, how fast
        the team closes them, and how much cash-on-delivery money is still with the couriers. Updated {dateTime(nowIso)} IST.
      </PageIntro>

      <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
        <Kpi testId="kpi-on-time" label="On-time delivery, last 7 days" value={pctText(k.on_time_7d)}
          badge={(k.on_time_7d ?? 0) >= 95 ? "on target" : "below 95% target"} badgeTone={(k.on_time_7d ?? 0) >= 95 ? "good" : "warn"}
          line={`${num(k.delivered_on_time_7d)} of ${num(k.delivered_7d)} delivered by the promised date`} hint="Promise = order date + 5 days (metro) or 7 days (tier-2)" />
        <Kpi testId="kpi-sla" label="Orders past their promise date" value={num(k.sla_breached)}
          badge={`${num(k.sla_at_risk)} more at risk`} badgeTone="warn"
          line="Not delivered, promise date already gone" hint="At risk = promise date within the next 24 hours" />
        <Kpi testId="kpi-open" label="Open tickets" value={num(k.open_tickets)}
          badge={`${num(k.overdue_tickets)} overdue`} badgeTone={k.overdue_tickets ? "bad" : "good"}
          line={`${num(k.pending_approval)} waiting for team lead approval`} hint={`Targets: P1 ${RULES.tatHours.P1}h, P2 ${RULES.tatHours.P2}h, P3 ${RULES.tatHours.P3}h`} />
        <Kpi testId="kpi-tat" label="Average time to resolve, 7 days" value={k.avg_tat_hours_7d === null ? "–" : `${k.avg_tat_hours_7d.toFixed(1)} h`}
          badge={`${pctText(k.within_tat_pct_7d, 0)} within target`} badgeTone={(k.within_tat_pct_7d ?? 0) >= 85 ? "good" : "warn"}
          line={`${num(k.resolved_7d)} tickets closed by people`} hint="Tickets the system closed itself are not counted" />
        <Kpi testId="kpi-cod" label="COD cash still with couriers" value={inr(k.cod_awaiting_amount)}
          badge={`${num(k.cod_awaiting_orders)} orders`}
          line={`${inr(k.cod_overdue_amount)} is more than 2 days late`} hint="Delivered and collected, not yet paid to the seller" />
        <Kpi testId="kpi-invoice" label="Orders held for invoice check" value={num(k.held_for_invoice)}
          badge="OCR" line={`COD orders above ${inr(RULES.invoiceCheckCodAbove)} wait for this`} hint="Order ref, name and amount must match the invoice" />
        <Kpi testId="kpi-orders" label="Orders placed today" value={num(k.orders_today)}
          badge={`${num(k.orders_same_time_yesterday)} by this time yesterday`} badgeTone="neutral"
          line={`${num(k.open_orders)} orders not yet delivered`} hint="Placed, packed, in transit or out for delivery" />
        <Kpi testId="kpi-approval" label="Waiting for approval" value={num(k.pending_approval)}
          badge="maker-checker" line={`Resolutions worth ${inr(RULES.approvalAbove)}+ need a second person`} hint="Nobody can approve their own work" />
      </div>

      <OrderFlowChart daily={o.daily} />

      <div className="grid grid-cols-1 gap-4 @5xl/main:grid-cols-5">
        <Card className="@5xl/main:col-span-3">
          <CardHeader>
            <CardTitle>Needs attention now</CardTitle>
            <CardDescription>Overdue first, then by priority and due time.</CardDescription>
            <CardAction><Button variant="outline" size="sm" asChild><Link href="/queue">All tickets</Link></Button></CardAction>
          </CardHeader>
          <CardContent>
            <Table data-testid="attention-table">
              <TableHeader><TableRow><TableHead>Ticket</TableHead><TableHead>Problem</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Due</TableHead></TableRow></TableHeader>
              <TableBody>
                {o.attention.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="whitespace-nowrap"><Link className="font-medium text-primary hover:underline" href={`/queue?ticket=${t.id}`}>{t.id}</Link> <PriorityBadge priority={t.priority} /></TableCell>
                    <TableCell className="max-w-[15rem] truncate" title={t.title}>{t.title}</TableCell>
                    <TableCell><StatusBadge status={t.status} /></TableCell>
                    <TableCell className={`text-right whitespace-nowrap ${Date.parse(t.due_at) < now.getTime() ? "text-destructive" : "text-muted-foreground"}`}>{dueText(t.due_at, nowIso)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card className="@5xl/main:col-span-2">
          <CardHeader>
            <CardTitle>Open tickets by kind</CardTitle>
            <CardDescription>What is creating work, and the last 7 days of tickets in and out.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              {o.by_type.map((t) => (
                <Link key={t.type} href={`/queue?type=${t.type}`} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm hover:bg-accent">
                  <span>{TYPE_LABEL[t.type] ?? t.type}</span>
                  <span className="flex items-center gap-2 tabular-nums">
                    {t.overdue > 0 && <Pill tone="bad">{t.overdue} overdue</Pill>}
                    <span className="font-semibold">{t.open}</span>
                  </span>
                </Link>
              ))}
            </div>
            <TicketFlowChart daily={o.daily} />
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-4 @5xl/main:grid-cols-5">
        <Card className="@5xl/main:col-span-3">
          <CardHeader>
            <CardTitle>Courier scorecard, last 14 days</CardTitle>
            <CardDescription>Which delivery partner keeps the promise, and who owes us COD money.</CardDescription>
            <CardAction><Button variant="outline" size="sm" asChild><a href="/api/reports/couriers.csv">Download CSV</a></Button></CardAction>
          </CardHeader>
          <CardContent>
            <Table data-testid="courier-table">
              <TableHeader><TableRow>
                <TableHead>Courier</TableHead><TableHead className="text-right">Shipped</TableHead><TableHead className="text-right">On time</TableHead>
                <TableHead className="text-right">Avg transit</TableHead><TableHead className="text-right">Open breaches</TableHead><TableHead className="text-right">COD gap</TableHead>
              </TableRow></TableHeader>
              <TableBody>
                {o.couriers.map((c) => (
                  <TableRow key={c.courier}>
                    <TableCell className="font-medium">{c.courier}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.shipments}</TableCell>
                    <TableCell className="text-right"><Pill tone={(c.on_time_pct ?? 0) >= 90 ? "good" : (c.on_time_pct ?? 0) >= 75 ? "warn" : "bad"}>{pctText(c.on_time_pct)}</Pill></TableCell>
                    <TableCell className="text-right tabular-nums">{c.avg_transit_days === null ? "–" : `${c.avg_transit_days.toFixed(1)} d`}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.open_breaches}</TableCell>
                    <TableCell className="text-right tabular-nums">{inr(c.cod_gap)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
        <Card className="@5xl/main:col-span-2">
          <CardHeader>
            <CardTitle>Team, last 7 days</CardTitle>
            <CardDescription>Tickets closed and how fast. Within target = closed before the TAT deadline.</CardDescription>
          </CardHeader>
          <CardContent>
            <Table data-testid="team-table">
              <TableHeader><TableRow><TableHead>Agent</TableHead><TableHead className="text-right">Open</TableHead><TableHead className="text-right">Closed</TableHead><TableHead className="text-right">Avg</TableHead><TableHead className="text-right">In target</TableHead></TableRow></TableHeader>
              <TableBody>
                {o.agents.map((a) => (
                  <TableRow key={a.agent}>
                    <TableCell className="font-medium">{a.agent}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.open}{a.overdue ? <span className="text-destructive"> ({a.overdue} late)</span> : null}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.resolved_7d}</TableCell>
                    <TableCell className="text-right tabular-nums">{a.avg_tat_hours === null ? "–" : `${a.avg_tat_hours.toFixed(1)} h`}</TableCell>
                    <TableCell className="text-right tabular-nums">{pctText(a.within_tat_pct, 0)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
