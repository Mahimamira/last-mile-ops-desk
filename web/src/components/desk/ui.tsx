// Small building blocks shared by every page: page intro, status badges, KPI card, label/value rows.
import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"
import { Card, CardAction, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"

export function PageIntro({ title, children, actions }: { title: string; children?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
      <div className="max-w-3xl space-y-1">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {children && <div className="text-sm leading-relaxed text-muted-foreground">{children}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

const TONE = {
  neutral: "border-border bg-muted text-muted-foreground",
  lavender: "border-primary/25 bg-primary/10 text-primary",
  good: "border-success/30 bg-success/10 text-success",
  warn: "border-warning/40 bg-warning/15 text-[oklch(0.5_0.12_60)] dark:text-warning",
  bad: "border-destructive/30 bg-destructive/10 text-destructive",
} as const
export type Tone = keyof typeof TONE

export function Pill({ tone = "neutral", children, className, ...rest }: { tone?: Tone; children: React.ReactNode; className?: string } & React.HTMLAttributes<HTMLSpanElement>) {
  return <Badge variant="outline" className={cn("font-medium", TONE[tone], className)} {...rest}>{children}</Badge>
}

const STATUS_TONE: Record<string, Tone> = {
  // tickets
  Open: "lavender", "In progress": "warn", "Pending approval": "warn", Escalated: "bad", Resolved: "good",
  // orders
  Placed: "neutral", Packed: "neutral", "In transit": "lavender", "Out for delivery": "lavender", Delivered: "good", Returned: "warn", Cancelled: "neutral",
  // documents / recon
  Pending: "warn", Verified: "good", Mismatch: "bad", Matched: "good", "Short paid": "bad", "Excess paid": "warn", "Not remitted": "bad", "Unknown AWB": "warn", Duplicate: "neutral",
}

export function StatusBadge({ status }: { status: string }) {
  return <Pill tone={STATUS_TONE[status] ?? "neutral"} data-testid="status-badge">{status}</Pill>
}

export function PriorityBadge({ priority }: { priority: string }) {
  return <Pill tone={priority === "P1" ? "bad" : priority === "P2" ? "warn" : "neutral"}>{priority}</Pill>
}

export function Kpi({ label, value, badge, badgeTone = "lavender", line, hint, testId }: {
  label: string; value: React.ReactNode; badge?: React.ReactNode; badgeTone?: Tone; line?: React.ReactNode; hint?: React.ReactNode; testId?: string
}) {
  return (
    <Card className="@container/card bg-gradient-to-t from-primary/5 to-card shadow-xs" data-testid={testId}>
      <CardHeader>
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl font-semibold tabular-nums @[250px]/card:text-3xl">{value}</CardTitle>
        {badge !== undefined && <CardAction><Pill tone={badgeTone}>{badge}</Pill></CardAction>}
      </CardHeader>
      {(line || hint) && (
        <CardFooter className="flex-col items-start gap-1 text-sm">
          {line && <div className="line-clamp-1 font-medium">{line}</div>}
          {hint && <div className="text-muted-foreground">{hint}</div>}
        </CardFooter>
      )}
    </Card>
  )
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-2 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </div>
  )
}

/** Shown while a page's data loads (each page streams inside a Suspense boundary). */
export function PageSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-64 animate-pulse rounded-md bg-muted" />
      <div className="grid grid-cols-1 gap-4 @xl/main:grid-cols-2 @5xl/main:grid-cols-4">
        {Array.from({ length: cards }, (_, i) => <div key={i} className="h-32 animate-pulse rounded-xl bg-muted" />)}
      </div>
      <div className="h-72 animate-pulse rounded-xl bg-muted" />
    </div>
  )
}

export function Mono({ children }: { children: React.ReactNode }) {
  return <span className="font-mono text-[0.8rem]">{children}</span>
}
