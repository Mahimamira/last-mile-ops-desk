import type { Metadata } from "next"
import { Suspense } from "react"
import { HBar, MonthlyRates } from "@/components/desk/charts"
import { Kpi, PageIntro, PageSkeleton, Pill } from "@/components/desk/ui"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { inr, num, pctText } from "@/lib/format"
import { insights } from "@/lib/metrics"
import { database, plain } from "@/lib/server"

export const metadata: Metadata = { title: "Insights (2025)" }

export default function InsightsPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={4} />}>
      <Insights />
    </Suspense>
  )
}

async function Insights() {
  const data = insights(await database())
  if (!data) return <PageIntro title="Insights (2025)">The 2025 history file is missing (data/orders_2025.csv).</PageIntro>
  const d = plain(data)
  const revenue = d.monthly.reduce((s, m) => s + m.revenue, 0)
  const breach = d.couriers.reduce((s, c) => s + c.breach_pct * c.orders, 0) / Math.max(1, d.couriers.reduce((s, c) => s + c.orders, 0))
  const fest = d.festive.find((f) => f.festive === 1)
  const normal = d.festive.find((f) => f.festive === 0)

  return (
    <>
      <PageIntro title="What a year of orders says (2025)">
        Before building the desk, a full year of order history ({num(d.total)} orders, simulated) was analysed to find
        where deliveries go wrong. These findings decided what the desk watches: courier performance every day, extra
        care in festive weeks, and an invoice check on COD orders.
      </PageIntro>

      <Card className="border-primary/30 bg-primary/5" data-testid="findings">
        <CardHeader><CardTitle>Findings</CardTitle><CardDescription>Plain numbers from the 2025 data. Each one is a SQL query in the sql/ folder of the project.</CardDescription></CardHeader>
        <CardContent>
          <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed">
            {d.findings.map((f, i) => <li key={i}>{f}</li>)}
          </ol>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
        <Kpi testId="ins-orders" label="Orders in 2025" value={num(d.total)} />
        <Kpi testId="ins-revenue" label="Net revenue" value={inr(revenue)} />
        <Kpi testId="ins-breach" label="Delivered late (SLA breach)" value={pctText(breach)} badge="target under 5%" badgeTone="bad" />
        <Kpi testId="ins-festive" label="Late in festive weeks" value={pctText(fest?.breach_pct)} badge={`normal weeks ${pctText(normal?.breach_pct)}`} badgeTone="warn" />
      </div>

      <Card>
        <CardHeader><CardTitle>Late deliveries and returns by month</CardTitle><CardDescription>The October to November jump is the festive season (Diwali sales).</CardDescription></CardHeader>
        <CardContent><MonthlyRates data={d.monthly} /></CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 @4xl/main:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Late deliveries by courier</CardTitle><CardDescription>% of delivered orders that arrived after the promised date.</CardDescription></CardHeader>
          <CardContent><HBar data={d.couriers} labelKey="courier" valueKey="breach_pct" label="Late %" unit="%" /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Late deliveries by region</CardTitle><CardDescription>Average days to deliver in brackets.</CardDescription></CardHeader>
          <CardContent><HBar data={d.regions.map((r) => ({ ...r, label: `${r.region} (${r.avg_days}d)` }))} labelKey="label" valueKey="breach_pct" label="Late %" unit="%" /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Why customers returned orders</CardTitle></CardHeader>
          <CardContent><HBar data={d.reasons} labelKey="reason" valueKey="orders" label="Orders" height={260} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Courier table</CardTitle><CardDescription>Same data as the chart, with volumes.</CardDescription></CardHeader>
          <CardContent>
            <Table data-testid="insights-couriers">
              <TableHeader><TableRow><TableHead>Courier</TableHead><TableHead className="text-right">Delivered</TableHead><TableHead className="text-right">Late</TableHead><TableHead className="text-right">Avg days</TableHead></TableRow></TableHeader>
              <TableBody>
                {d.couriers.map((c) => (
                  <TableRow key={c.courier}>
                    <TableCell className="font-medium">{c.courier}</TableCell>
                    <TableCell className="text-right tabular-nums">{num(c.orders)}</TableCell>
                    <TableCell className="text-right"><Pill tone={c.breach_pct > 30 ? "bad" : c.breach_pct > 15 ? "warn" : "good"}>{pctText(c.breach_pct)}</Pill></TableCell>
                    <TableCell className="text-right tabular-nums">{c.avg_days}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <p className="mt-3 text-sm text-muted-foreground">
              How the desk uses this: the courier scorecard on the Overview shows each courier&apos;s on-time rate for the
              last 14 days, so a courier slipping back to its 2025 level is visible within days, not at month end.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  )
}
