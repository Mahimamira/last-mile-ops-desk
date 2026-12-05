"use client"
// Recharts through the shadcn chart wrapper, coloured from the lavender --chart-* tokens.
import { useState } from "react"
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, XAxis, YAxis } from "recharts"
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import {
  ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig,
} from "@/components/ui/chart"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { shortDay } from "@/lib/format"

type Day = { date: string; placed: number; delivered: number; late: number; tickets_opened: number; tickets_resolved: number }

const flowConfig = {
  placed: { label: "Orders placed", color: "var(--chart-2)" },
  delivered: { label: "Delivered", color: "var(--chart-1)" },
  late: { label: "Delivered late", color: "var(--chart-5)" },
} satisfies ChartConfig

export function OrderFlowChart({ daily }: { daily: Day[] }) {
  const [range, setRange] = useState("14")
  const data = daily.slice(-Number(range))
  return (
    <Card className="@container/card" data-testid="order-flow-chart">
      <CardHeader>
        <CardTitle>Orders in, deliveries out</CardTitle>
        <CardDescription>Per day (IST). The pink line is deliveries that arrived after the promised date.</CardDescription>
        <CardAction>
          <ToggleGroup type="single" value={range} onValueChange={(v) => v && setRange(v)} variant="outline" className="*:data-[slot=toggle-group-item]:px-3!">
            <ToggleGroupItem value="14">14 days</ToggleGroupItem>
            <ToggleGroupItem value="7">7 days</ToggleGroupItem>
          </ToggleGroup>
        </CardAction>
      </CardHeader>
      <CardContent className="px-2 sm:px-6">
        <ChartContainer config={flowConfig} className="aspect-auto h-[260px] w-full">
          <AreaChart data={data} margin={{ left: 0, right: 8 }}>
            <defs>
              {(["placed", "delivered"] as const).map((k) => (
                <linearGradient key={k} id={`fill-${k}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={`var(--color-${k})`} stopOpacity={0.55} />
                  <stop offset="95%" stopColor={`var(--color-${k})`} stopOpacity={0.05} />
                </linearGradient>
              ))}
            </defs>
            <CartesianGrid vertical={false} />
            <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} minTickGap={24} tickFormatter={shortDay} />
            <YAxis tickLine={false} axisLine={false} width={32} />
            <ChartTooltip cursor={false} content={<ChartTooltipContent labelFormatter={(v) => shortDay(String(v))} indicator="dot" />} />
            <Area dataKey="placed" type="monotone" fill="url(#fill-placed)" stroke="var(--color-placed)" strokeWidth={2} />
            <Area dataKey="delivered" type="monotone" fill="url(#fill-delivered)" stroke="var(--color-delivered)" strokeWidth={2} />
            <Area dataKey="late" type="monotone" fill="transparent" stroke="var(--color-late)" strokeWidth={2} strokeDasharray="4 3" />
            <ChartLegend content={<ChartLegendContent />} />
          </AreaChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}

const ticketConfig = {
  tickets_opened: { label: "Tickets opened", color: "var(--chart-3)" },
  tickets_resolved: { label: "Tickets resolved", color: "var(--chart-1)" },
} satisfies ChartConfig

export function TicketFlowChart({ daily }: { daily: Day[] }) {
  return (
    <ChartContainer config={ticketConfig} className="aspect-auto h-[220px] w-full">
      <BarChart data={daily.slice(-7)} margin={{ left: 0, right: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={shortDay} />
        <YAxis tickLine={false} axisLine={false} width={28} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(v) => shortDay(String(v))} />} />
        <Bar dataKey="tickets_opened" fill="var(--color-tickets_opened)" radius={4} />
        <Bar dataKey="tickets_resolved" fill="var(--color-tickets_resolved)" radius={4} />
        <ChartLegend content={<ChartLegendContent />} />
      </BarChart>
    </ChartContainer>
  )
}

/** Horizontal bars, one per category. Used on Insights. */
export function HBar({ data, valueKey, labelKey, label, unit = "", height = 240 }: {
  data: Record<string, string | number>[]; valueKey: string; labelKey: string; label: string; unit?: string; height?: number
}) {
  const config = { [valueKey]: { label, color: "var(--chart-1)" } } satisfies ChartConfig
  return (
    <ChartContainer config={config} className="aspect-auto w-full" style={{ height }}>
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 24 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" tickLine={false} axisLine={false} tickFormatter={(v) => `${v}${unit}`} />
        <YAxis type="category" dataKey={labelKey} tickLine={false} axisLine={false} width={110} />
        <ChartTooltip cursor={false} content={<ChartTooltipContent hideLabel={false} />} />
        <Bar dataKey={valueKey} fill={`var(--color-${valueKey})`} radius={5} />
      </BarChart>
    </ChartContainer>
  )
}

const monthConfig = {
  breach_pct: { label: "SLA breach %", color: "var(--chart-5)" },
  return_pct: { label: "Return %", color: "var(--chart-1)" },
} satisfies ChartConfig

export function MonthlyRates({ data }: { data: { month: string; breach_pct: number; return_pct: number }[] }) {
  const label = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-IN", { month: "short", timeZone: "UTC" })
  return (
    <ChartContainer config={monthConfig} className="aspect-auto h-[260px] w-full">
      <LineChart data={data} margin={{ left: 0, right: 12 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} tickFormatter={label} />
        <YAxis tickLine={false} axisLine={false} width={36} tickFormatter={(v) => `${v}%`} />
        <ChartTooltip content={<ChartTooltipContent labelFormatter={(v) => label(String(v))} />} />
        <Line dataKey="breach_pct" type="monotone" stroke="var(--color-breach_pct)" strokeWidth={2.5} dot={false} />
        <Line dataKey="return_pct" type="monotone" stroke="var(--color-return_pct)" strokeWidth={2.5} dot={false} />
        <ChartLegend content={<ChartLegendContent />} />
      </LineChart>
    </ChartContainer>
  )
}
