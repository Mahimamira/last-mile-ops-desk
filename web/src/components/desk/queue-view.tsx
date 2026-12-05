"use client"
// The work queue: tabs + table on the left, ticket detail and actions in a side sheet.
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { DataTable, type Col } from "@/components/desk/data-table"
import { Field, Mono, PriorityBadge, StatusBadge } from "@/components/desk/ui"
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Textarea } from "@/components/ui/textarea"
import { ROLE_PEOPLE, useRole } from "@/hooks/use-role"
import { api, json, TYPE_LABEL } from "@/lib/client"
import { dateTime, dueText, inr } from "@/lib/format"
import type { Ticket } from "@/lib/tickets"

type Detail = {
  ticket: Ticket
  history: { at: string; actor: string; action: string; detail: string }[]
  order: Record<string, string | number | null> | null
  raw: Record<string, string> | null
}

const TABS = [
  { value: "open", label: "Open" },
  { value: "mine", label: "Mine" },
  { value: "unassigned", label: "Unassigned" },
  { value: "overdue", label: "Overdue" },
  { value: "approval", label: "Needs approval" },
  { value: "resolved", label: "Resolved" },
] as const
type Tab = (typeof TABS)[number]["value"]

export function QueueView({ tickets, nowIso, initialTicket, initialType, resolutionCodes }: {
  tickets: Ticket[]; nowIso: string; initialTicket: string; initialType: string; resolutionCodes: Record<string, string[]>
}) {
  const role = useRole()
  const me = ROLE_PEOPLE[role].name
  const now = Date.parse(nowIso)
  const [tab, setTab] = useState<Tab>("open")
  const [type, setType] = useState(TYPE_LABEL[initialType] ? initialType : "all")
  const [openId, setOpenId] = useState<string | null>(initialTicket || null)

  const isOpen = (t: Ticket) => t.status !== "Resolved"
  const inTab: Record<Tab, (t: Ticket) => boolean> = {
    open: isOpen,
    mine: (t) => isOpen(t) && t.owner === me,
    unassigned: (t) => isOpen(t) && !t.owner,
    overdue: (t) => isOpen(t) && Date.parse(t.due_at) < now,
    approval: (t) => t.status === "Pending approval",
    resolved: (t) => !isOpen(t),
  }
  const ofType = (t: Ticket) => type === "all" || t.type === type
  const rows = tickets.filter((t) => ofType(t) && inTab[tab](t))

  const columns = useMemo<Col<Ticket>[]>(() => [
    { accessorKey: "id", header: "Ticket", cell: ({ row }) => <span className="font-medium text-primary">{row.original.id}</span> },
    { accessorKey: "priority", header: "Priority", cell: ({ row }) => <PriorityBadge priority={row.original.priority} /> },
    { accessorKey: "type", header: "Kind", cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground">{TYPE_LABEL[row.original.type]}</span> },
    { accessorKey: "title", header: "Problem", cell: ({ row }) => <div className="max-w-[22rem] truncate" title={row.original.title}>{row.original.title}</div> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "owner", header: "Owner", cell: ({ row }) => row.original.owner ?? <span className="text-muted-foreground">Unassigned</span> },
    {
      accessorKey: "due_at", header: "Due",
      cell: ({ row }) => {
        const t = row.original
        if (t.status === "Resolved") return <span className="whitespace-nowrap text-muted-foreground">closed {dateTime(t.resolved_at)}</span>
        const late = Date.parse(t.due_at) < now
        return <span className={`whitespace-nowrap ${late ? "font-medium text-destructive" : "text-muted-foreground"}`}>{dueText(t.due_at, nowIso)}</span>
      },
    },
    { accessorKey: "amount", header: "Value", cell: ({ row }) => <span className="tabular-nums">{row.original.amount ? inr(row.original.amount) : "–"}</span> },
  ], [now, nowIso])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={tab} onValueChange={(v) => setTab(v as Tab)}>
          <TabsList className="h-auto flex-wrap">
            {TABS.map((t) => (
              <TabsTrigger key={t.value} value={t.value} data-testid={`tab-${t.value}`}>
                {t.label}
                <span className="ml-1 rounded-full bg-background/70 px-1.5 text-xs tabular-nums text-muted-foreground">
                  {tickets.filter((x) => ofType(x) && inTab[t.value](x)).length}
                </span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Select value={type} onValueChange={setType}>
          <SelectTrigger className="w-56" data-testid="type-filter"><SelectValue>{type === "all" ? "All kinds of ticket" : TYPE_LABEL[type]}</SelectValue></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All kinds of ticket</SelectItem>
            {Object.entries(TYPE_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      <DataTable
        key={`${tab}-${type}`}
        columns={columns}
        data={rows}
        testId="queue-table"
        rowTestId={(t) => `ticket-row-${t.id}`}
        searchPlaceholder="Search ticket, order or problem…"
        onRowClick={(t) => setOpenId(t.id)}
        empty={tab === "mine" ? "Nothing assigned to you. Pick one from Unassigned." : "No tickets here."}
      />

      <TicketSheet
        id={openId}
        resolutionCodes={resolutionCodes}
        onClose={() => {
          setOpenId(null)
          if (window.location.search.includes("ticket=")) window.history.replaceState(null, "", "/queue")
        }}
      />
    </div>
  )
}

const VERB: Record<string, string> = {
  assign: "Assigned", start: "Started", resolve: "Resolution saved", escalate: "Escalated", approve: "Approved", reject: "Sent back",
}

function TicketSheet({ id, onClose, resolutionCodes }: { id: string | null; onClose: () => void; resolutionCodes: Record<string, string[]> }) {
  const router = useRouter()
  const role = useRole()
  const me = ROLE_PEOPLE[role].name
  const [data, setData] = useState<Detail | null>(null)
  const [busy, setBusy] = useState(false)
  const [mode, setMode] = useState<null | "resolve" | "escalate" | "reject">(null)
  const [code, setCode] = useState("")
  const [note, setNote] = useState("")

  const load = useCallback(async () => {
    if (!id) return
    const d = await api<Detail>(`/api/tickets/${id}`)
    setData(d)
  }, [id])

  // A different ticket was opened: clear the old one while rendering, not in an effect.
  const [shownId, setShownId] = useState(id)
  if (id !== shownId) {
    setShownId(id)
    setData(null); setMode(null); setCode(""); setNote("")
  }

  useEffect(() => {
    if (!id) return
    let current = true
    api<Detail>(`/api/tickets/${id}`).then((detail) => { if (current) setData(detail) })
    return () => { current = false }
  }, [id])

  async function act(body: Record<string, unknown>) {
    if (!id) return
    setBusy(true)
    const r = await api<{ ticket: Ticket }>(`/api/tickets/${id}`, json("PATCH", body))
    setBusy(false)
    if (!r) return
    const t = r.ticket
    toast.success(`${VERB[String(body.action)]}: ${t.id}`, {
      description: t.status === "Pending approval" ? "Value is ₹10,000 or more, so the team lead must approve it." : `Status is now ${t.status}.`,
    })
    setMode(null); setNote(""); setCode("")
    await load()
    router.refresh()
  }

  const t = data?.ticket
  const now = new Date().toISOString()

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-xl" data-testid="ticket-sheet">
        <SheetHeader className="border-b">
          <div className="flex flex-wrap items-center gap-2">
            <Mono>{id}</Mono>
            {t && <PriorityBadge priority={t.priority} />}
            {t && <StatusBadge status={t.status} />}
          </div>
          <SheetTitle className="text-base leading-snug" data-testid="ticket-title">{t?.title ?? "Loading…"}</SheetTitle>
          {t && <SheetDescription>{TYPE_LABEL[t.type]} · rule {t.rule_code}</SheetDescription>}
        </SheetHeader>

        {t && data && (
          <div className="flex flex-col gap-5 p-4">
            <section>
              <h3 className="mb-1 text-sm font-medium">What is wrong</h3>
              <p className="text-sm leading-relaxed text-muted-foreground" data-testid="ticket-detail">{t.detail}</p>
            </section>

            <dl className="divide-y rounded-lg border px-3">
              <Field label="Owner">{t.owner ?? <span className="text-muted-foreground">Unassigned</span>}</Field>
              <Field label="Opened">{dateTime(t.created_at)} IST</Field>
              <Field label="Deadline">
                {dateTime(t.due_at)} IST{" "}
                {t.status !== "Resolved" && (
                  <span className={Date.parse(t.due_at) < Date.parse(now) ? "text-destructive" : "text-muted-foreground"}>({dueText(t.due_at, now)})</span>
                )}
              </Field>
              <Field label="Value">{t.amount ? inr(t.amount) : "–"}{t.needs_approval ? " · needs team lead approval" : ""}</Field>
              {t.order_id && <Field label="Order"><Link className="text-primary hover:underline" href={`/orders?order=${t.order_id}`}>{t.order_id}</Link></Field>}
              {t.ref_id && <Field label="Came from">{t.ref_id}{t.row_no ? `, row ${t.row_no}` : ""}</Field>}
            </dl>

            {data.raw && (
              <section>
                <h3 className="mb-1 text-sm font-medium">The row exactly as the seller sent it</h3>
                <dl className="divide-y rounded-lg border bg-muted/30 px-3" data-testid="raw-row">
                  {Object.entries(data.raw).map(([k, v]) => <Field key={k} label={k}><Mono>{v === "" ? "(empty)" : v}</Mono></Field>)}
                </dl>
              </section>
            )}

            {data.order && (
              <section>
                <h3 className="mb-1 text-sm font-medium">Order</h3>
                <dl className="divide-y rounded-lg border px-3">
                  <Field label="Customer">{String(data.order.customer_name)}, {String(data.order.city)}</Field>
                  <Field label="Courier / AWB">{String(data.order.courier)} · <Mono>{String(data.order.awb ?? "–")}</Mono></Field>
                  <Field label="Status"><StatusBadge status={String(data.order.status)} /></Field>
                  <Field label="Amount">{inr(Number(data.order.amount))} ({String(data.order.payment_mode)})</Field>
                  <Field label="Promised by">{dateTime(String(data.order.promised_at))}</Field>
                  <Field label="Delivered">{data.order.delivered_at ? dateTime(String(data.order.delivered_at)) : "Not yet"}</Field>
                </dl>
              </section>
            )}

            {(t.resolution_code || t.resolution_note) && (
              <section>
                <h3 className="mb-1 text-sm font-medium">Resolution</h3>
                <dl className="divide-y rounded-lg border px-3">
                  {t.resolution_code && <Field label="Reason">{t.resolution_code}</Field>}
                  {t.resolution_note && <Field label="Note">{t.resolution_note}</Field>}
                  {t.submitted_by && <Field label="Done by">{t.submitted_by}</Field>}
                  {t.approved_by && <Field label="Approved by">{t.approved_by}</Field>}
                </dl>
              </section>
            )}

            <section>
              <h3 className="mb-2 text-sm font-medium">History</h3>
              <ol className="space-y-2 border-l pl-4" data-testid="ticket-history">
                {data.history.map((h, i) => (
                  <li key={i} className="relative text-sm">
                    <span className="absolute top-1.5 -left-[1.3rem] size-2 rounded-full bg-primary/60" />
                    <div><span className="font-medium">{h.actor}</span> <span className="text-muted-foreground">{h.action.replace("ticket.", "").replaceAll("_", " ")}</span></div>
                    <div className="text-xs text-muted-foreground">{dateTime(h.at)}{h.detail ? ` · ${h.detail}` : ""}</div>
                  </li>
                ))}
              </ol>
            </section>
          </div>
        )}

        {t && (
          <SheetFooter className="mt-auto border-t bg-muted/30">
            <div className="text-xs text-muted-foreground">Acting as <b>{me}</b> ({role === "checker" ? "checker" : "agent"}). Switch at the bottom left.</div>

            {mode && (
              <div className="flex flex-col gap-3 rounded-lg border bg-background p-3" data-testid="action-form">
                {mode === "resolve" && (
                  <div className="flex flex-col gap-1.5">
                    <Label>Reason</Label>
                    <Select value={code} onValueChange={setCode}>
                      <SelectTrigger data-testid="resolution-code"><SelectValue placeholder="Pick what fixed it" /></SelectTrigger>
                      <SelectContent>{(resolutionCodes[t.type] ?? []).map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                )}
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="note">{mode === "resolve" ? "What you did (min 10 characters)" : mode === "escalate" ? "Why it needs escalation" : "Why it is sent back"}</Label>
                  <Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} data-testid="action-note"
                    placeholder={mode === "resolve" ? "e.g. Called Delhivery hub, parcel re-attempted, delivered 4 Dec" : ""} />
                </div>
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy} data-testid="submit-action"
                    onClick={() => act(mode === "resolve" ? { action: "resolve", resolution_code: code, note } : { action: mode, note })}>
                    {mode === "resolve" ? "Save resolution" : mode === "escalate" ? "Escalate" : "Send back"}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setMode(null)}>Cancel</Button>
                </div>
              </div>
            )}

            {!mode && (
              <div className="flex flex-wrap gap-2" data-testid="ticket-actions">
                {t.status !== "Resolved" && t.owner !== me && role === "agent" && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => act({ action: "assign", owner: me })} data-testid="action-assign">Assign to me</Button>
                )}
                {(t.status === "Open" || t.status === "Escalated") && (
                  <Button size="sm" disabled={busy} onClick={() => act({ action: "start" })} data-testid="action-start">Start work</Button>
                )}
                {t.status === "In progress" && (
                  <Button size="sm" disabled={busy} onClick={() => setMode("resolve")} data-testid="action-resolve">Resolve</Button>
                )}
                {(t.status === "Open" || t.status === "In progress") && (
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode("escalate")} data-testid="action-escalate">Escalate</Button>
                )}
                {t.status === "Pending approval" && role === "checker" && t.submitted_by !== me && (
                  <>
                    <Button size="sm" disabled={busy} onClick={() => act({ action: "approve" })} data-testid="action-approve">Approve</Button>
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode("reject")} data-testid="action-reject">Send back</Button>
                  </>
                )}
              </div>
            )}

            {t.status === "Pending approval" && role === "checker" && t.submitted_by === me && (
              <Alert data-testid="own-approval-note">
                <AlertTitle>You sent this for approval</AlertTitle>
                <AlertDescription>
                  Nobody can approve their own resolution. Another checker has to approve it.
                </AlertDescription>
              </Alert>
            )}

            {t.status === "Pending approval" && role === "agent" && (
              <Alert>
                <AlertTitle>Waiting for the team lead</AlertTitle>
                <AlertDescription>
                  {t.submitted_by} sent this for approval. A second person must check it because it is worth {inr(t.amount)}.
                  Switch the role to the checker (bottom left) to approve it.
                </AlertDescription>
              </Alert>
            )}
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
