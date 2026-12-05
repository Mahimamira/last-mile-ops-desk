"use client"
// Orders list with filters, and an order sheet that pulls together everything the desk knows about one order.
import Link from "next/link"
import { useEffect, useMemo, useState } from "react"
import { DataTable, type Col } from "@/components/desk/data-table"
import { Field, Mono, PriorityBadge, StatusBadge } from "@/components/desk/ui"
import { Button } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api } from "@/lib/client"
import { dateOnly, dateTime, inr } from "@/lib/format"
import type { OrderRow } from "@/lib/queries"

type Detail = {
  order: OrderRow
  tickets: { id: string; type: string; rule_code: string; title: string; status: string; priority: string; owner: string | null; created_at: string; resolved_at: string | null }[]
  documents: { id: string; invoice_no: string; status: string; uploaded_at: string; checked_at: string | null; checked_by: string | null }[]
  recon: { run_id: string; expected: number; remitted: number; status: string }[]
}

const OPEN = ["Placed", "Packed", "In transit", "Out for delivery"]

function FilterSelect({ value, onChange, all, options, testId }: { value: string; onChange: (v: string) => void; all: string; options: string[]; testId: string }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-44" data-testid={testId}><SelectValue>{value === "all" ? all : value}</SelectValue></SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{all}</SelectItem>
        {options.map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}
      </SelectContent>
    </Select>
  )
}

export function OrdersView({ orders, nowIso, initialOrder }: { orders: OrderRow[]; nowIso: string; initialOrder: string }) {
  const now = Date.parse(nowIso)
  const [status, setStatus] = useState("all")
  const [courier, setCourier] = useState("all")
  const [payment, setPayment] = useState("all")
  const [lateOnly, setLateOnly] = useState(false)
  const [openId, setOpenId] = useState<string | null>(initialOrder || null)

  const isLate = (o: OrderRow) => o.status !== "Cancelled" && (o.delivered_at ? o.delivered_at > o.promised_at : now > Date.parse(o.promised_at))
  const uniq = (k: keyof OrderRow) => [...new Set(orders.map((o) => String(o[k])))].sort()
  const rows = orders.filter((o) =>
    (status === "all" || o.status === status) && (courier === "all" || o.courier === courier) &&
    (payment === "all" || o.payment_mode === payment) && (!lateOnly || isLate(o)))

  const columns = useMemo<Col<OrderRow>[]>(() => [
    { accessorKey: "order_id", header: "Order", cell: ({ row }) => <span className="font-medium text-primary">{row.original.order_id}</span> },
    { accessorKey: "order_date", header: "Placed", cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground">{dateTime(row.original.order_date)}</span> },
    { accessorKey: "customer_name", header: "Customer", cell: ({ row }) => <span className="whitespace-nowrap">{row.original.customer_name}<span className="text-muted-foreground">, {row.original.city}</span></span> },
    { accessorKey: "amount", header: "Amount", cell: ({ row }) => <span className="tabular-nums">{inr(row.original.amount)}</span> },
    { accessorKey: "payment_mode", header: "Payment" },
    { accessorKey: "courier", header: "Courier", cell: ({ row }) => <span className="whitespace-nowrap">{row.original.courier}</span> },
    { accessorKey: "status", header: "Status", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    {
      accessorKey: "promised_at", header: "Promised by",
      cell: ({ row }) => {
        const o = row.original
        return <span className={`whitespace-nowrap ${isLate(o) ? "font-medium text-destructive" : "text-muted-foreground"}`}>{dateOnly(o.promised_at)}{isLate(o) ? (OPEN.includes(o.status) ? " · late" : " · was late") : ""}</span>
      },
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [now])

  return (
    <div className="flex flex-col gap-4">
      <DataTable
        key={`${status}-${courier}-${payment}-${lateOnly}`}
        columns={columns}
        data={rows}
        testId="orders-table"
        rowTestId={(o) => `order-row-${o.order_id}`}
        searchPlaceholder="Search order, customer, city or AWB…"
        searchText={(o) => `${o.order_id} ${o.customer_name} ${o.city} ${o.awb ?? ""} ${o.pincode}`}
        onRowClick={(o) => setOpenId(o.order_id)}
        toolbar={
          <>
            <FilterSelect value={status} onChange={setStatus} all="All statuses" options={uniq("status")} testId="filter-status" />
            <FilterSelect value={courier} onChange={setCourier} all="All couriers" options={uniq("courier")} testId="filter-courier" />
            <FilterSelect value={payment} onChange={setPayment} all="All payments" options={uniq("payment_mode")} testId="filter-payment" />
            <Button variant={lateOnly ? "default" : "outline"} size="sm" onClick={() => setLateOnly(!lateOnly)} data-testid="filter-late">
              Late only
            </Button>
          </>
        }
      />
      <OrderSheet id={openId} onClose={() => {
        setOpenId(null)
        if (window.location.search.includes("order=")) window.history.replaceState(null, "", "/orders")
      }} />
    </div>
  )
}

function OrderSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const [d, setD] = useState<Detail | null>(null)
  // A different order was opened: clear the old one while rendering, not in an effect.
  const [shownId, setShownId] = useState(id)
  if (id !== shownId) {
    setShownId(id)
    setD(null)
  }
  useEffect(() => {
    if (!id) return
    let current = true
    api<Detail>(`/api/orders/${id}`).then((detail) => { if (current) setD(detail) })
    return () => { current = false }
  }, [id])
  const o = d?.order

  return (
    <Sheet open={!!id} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-xl" data-testid="order-sheet">
        <SheetHeader className="border-b">
          <div className="flex items-center gap-2"><Mono>{id}</Mono>{o && <StatusBadge status={o.status} />}</div>
          <SheetTitle>{o ? `${o.customer_name}, ${o.city}` : "Loading…"}</SheetTitle>
          {o && <SheetDescription>{o.category} · {o.quantity} × {inr(o.unit_price)}{o.discount_pct ? ` − ${o.discount_pct}%` : ""} = {inr(o.amount)} ({o.payment_mode})</SheetDescription>}
        </SheetHeader>
        {o && d && (
          <div className="flex flex-col gap-5 p-4">
            <dl className="divide-y rounded-lg border px-3">
              <Field label="Placed">{dateTime(o.order_date)} IST</Field>
              <Field label="Courier / AWB">{o.courier} · <Mono>{o.awb ?? "–"}</Mono></Field>
              <Field label="Shipped">{o.shipped_at ? dateTime(o.shipped_at) : "Not yet"}</Field>
              <Field label="Promised by">{dateTime(o.promised_at)} (tier-{o.city_tier} city, {o.city_tier === 1 ? 5 : 7} days)</Field>
              <Field label="Delivered">{o.delivered_at ? dateTime(o.delivered_at) : "Not yet"}</Field>
              <Field label="Pincode / region">{o.pincode} · {o.region}</Field>
              <Field label="Came from">{o.source === "seed" ? "Order system" : `Seller file ${o.source}`}</Field>
            </dl>

            <section>
              <h3 className="mb-2 text-sm font-medium">Tickets on this order</h3>
              {d.tickets.length === 0 ? <p className="text-sm text-muted-foreground">None. Nothing has gone wrong with this order.</p> : (
                <Table>
                  <TableHeader><TableRow><TableHead>Ticket</TableHead><TableHead>Problem</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {d.tickets.map((t) => (
                      <TableRow key={t.id}>
                        <TableCell className="whitespace-nowrap"><Link className="text-primary hover:underline" href={`/queue?ticket=${t.id}`}>{t.id}</Link> <PriorityBadge priority={t.priority} /></TableCell>
                        <TableCell className="max-w-[11rem] truncate" title={t.title}>{t.title}</TableCell>
                        <TableCell><StatusBadge status={t.status} /></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </section>

            {d.documents.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">Invoice check</h3>
                {d.documents.map((doc) => (
                  <div key={doc.id} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                    <span><Link className="text-primary hover:underline" href={`/documents?doc=${doc.id}`}>{doc.id}</Link> · invoice {doc.invoice_no}</span>
                    <StatusBadge status={doc.status} />
                  </div>
                ))}
              </section>
            )}

            {d.recon.length > 0 && (
              <section>
                <h3 className="mb-2 text-sm font-medium">COD money from the courier</h3>
                {d.recon.map((r, i) => (
                  <div key={i} className="flex items-center justify-between rounded-lg border px-3 py-2 text-sm">
                    <span><Link className="text-primary hover:underline" href={`/reconciliation?run=${r.run_id}`}>{r.run_id}</Link> · expected {inr(r.expected, 2)}, paid {inr(r.remitted, 2)}</span>
                    <StatusBadge status={r.status} />
                  </div>
                ))}
              </section>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
