"use client"
// Invoice check: list of seller invoices, and a sheet that shows the image, runs OCR and compares it with the order.
import Link from "next/link"
import { useRouter } from "next/navigation"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { CheckIcon, ScanTextIcon, UploadIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { DataTable, type Col } from "@/components/desk/data-table"
import { Field, Mono, Pill, StatusBadge } from "@/components/desk/ui"
import { Button } from "@/components/ui/button"
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { api } from "@/lib/client"
import { dateTime, inr } from "@/lib/format"
import type { DocRow } from "@/lib/documents"

type DocItem = Omit<DocRow, "ocr_json"> & { customer_name: string; amount: number; order_status: string; city: string; has_ocr: boolean }
type Check = { field: string; expected: string; found: string; ok: boolean }
type Ocr = { text: string; confidence: number; checks: Check[]; ms: number; source: string; fields: Record<string, string | number | null> }
type Detail = {
  document: Omit<DocRow, "ocr_json">
  order: { order_id: string; customer_name: string; amount: number; payment_mode: string; status: string; city: string }
  ocr: Ocr | null
  image_url: string
}

export function DocumentsView({ docs, initialDoc }: { docs: DocItem[]; initialDoc: string }) {
  const [openId, setOpenId] = useState<string | null>(initialDoc || null)
  const columns = useMemo<Col<DocItem>[]>(() => [
    { accessorKey: "id", header: "Document", cell: ({ row }) => <span className="font-medium text-primary">{row.original.id}</span> },
    { accessorKey: "order_id", header: "Order" },
    { accessorKey: "customer_name", header: "Customer", cell: ({ row }) => <span className="whitespace-nowrap">{row.original.customer_name}<span className="text-muted-foreground">, {row.original.city}</span></span> },
    { accessorKey: "amount", header: "COD amount", cell: ({ row }) => <span className="tabular-nums">{inr(row.original.amount)}</span> },
    { accessorKey: "invoice_no", header: "Invoice no.", cell: ({ row }) => <Mono>{row.original.invoice_no}</Mono> },
    { accessorKey: "uploaded_at", header: "Received", cell: ({ row }) => <span className="whitespace-nowrap text-muted-foreground">{dateTime(row.original.uploaded_at)}</span> },
    { accessorKey: "status", header: "Check", cell: ({ row }) => <StatusBadge status={row.original.status} /> },
    { accessorKey: "checked_by", header: "Checked by", cell: ({ row }) => row.original.checked_by ?? <span className="text-muted-foreground">Waiting</span> },
  ], [])
  const pending = docs.filter((d) => d.status === "Pending").length

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2 text-sm">
        <Pill tone="warn">{pending} waiting for a check</Pill>
        <Pill tone="good">{docs.filter((d) => d.status === "Verified").length} verified</Pill>
        <Pill tone="bad">{docs.filter((d) => d.status === "Mismatch").length} mismatched</Pill>
      </div>
      <DataTable columns={columns} data={docs} testId="documents-table" rowTestId={(d) => `doc-row-${d.id}`}
        searchPlaceholder="Search document, order or customer…" onRowClick={(d) => setOpenId(d.id)} />
      <DocumentSheet id={openId} onClose={() => {
        setOpenId(null)
        if (window.location.search.includes("doc=")) window.history.replaceState(null, "", "/documents")
      }} />
    </div>
  )
}

function DocumentSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const router = useRouter()
  const [d, setD] = useState<Detail | null>(null)
  const [busy, setBusy] = useState(false)
  const [ticket, setTicket] = useState<string | null>(null)
  const scan = useRef<HTMLInputElement>(null)

  // A different document was opened: clear the old one while rendering, not in an effect.
  const [shownId, setShownId] = useState(id)
  if (id !== shownId) {
    setShownId(id)
    setD(null)
    setTicket(null)
  }

  const load = useCallback(async () => {
    if (id) setD(await api<Detail>(`/api/documents/${id}`))
  }, [id])
  useEffect(() => {
    if (!id) return
    let current = true
    api<Detail>(`/api/documents/${id}`).then((detail) => { if (current) setD(detail) })
    return () => { current = false }
  }, [id])

  async function verify(image?: File) {
    if (!id) return
    setBusy(true)
    let init: RequestInit = { method: "POST" }
    if (image) {
      const form = new FormData()
      form.append("image", image)
      init = { method: "POST", body: form }
    }
    const r = await api<{ outcome: string; ticket_id: string | null; ocr: Ocr }>(`/api/documents/${id}/verify`, init)
    setBusy(false)
    if (!r) return
    setTicket(r.ticket_id)
    if (r.outcome === "Verified") toast.success(`${id} verified`, { description: `All 3 fields match. Order released for packing. OCR took ${(r.ocr.ms / 1000).toFixed(1)}s.` })
    else toast.error(`${id}: invoice does not match the order`, { description: `Ticket ${r.ticket_id} raised for the seller to send a corrected invoice.` })
    await load()
    router.refresh()
  }

  const doc = d?.document
  return (
    <Sheet open={!!id} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full gap-0 overflow-y-auto data-[side=right]:sm:max-w-2xl" data-testid="document-sheet">
        <SheetHeader className="border-b">
          <div className="flex items-center gap-2"><Mono>{id}</Mono>{doc && <StatusBadge status={doc.status} />}</div>
          <SheetTitle>{d ? `Invoice ${doc!.invoice_no} for ${d.order.order_id}` : "Loading…"}</SheetTitle>
          {d && <SheetDescription>{d.order.customer_name}, {d.order.city} · {inr(d.order.amount)} {d.order.payment_mode} · order is <b>{d.order.status}</b></SheetDescription>}
        </SheetHeader>
        {d && doc && (
          <div className="flex flex-col gap-5 p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`${d.image_url}?v=${doc.status}`} alt={`Seller invoice ${doc.invoice_no}`} className="w-full rounded-lg border bg-white" data-testid="invoice-image" />

            {doc.status === "Pending" ? (
              <div className="flex flex-col gap-2 rounded-lg border bg-muted/30 p-3">
                <p className="text-sm text-muted-foreground">Run the check on the invoice above, or upload a different scan (PNG or JPG, up to 4 MB).</p>
                <div className="flex flex-wrap gap-2">
                  <Button onClick={() => verify()} disabled={busy} data-testid="run-ocr"><ScanTextIcon className={busy ? "animate-pulse" : ""} /> {busy ? "Reading the invoice…" : "Run OCR check"}</Button>
                  <Button variant="outline" onClick={() => scan.current?.click()} disabled={busy}><UploadIcon /> Check another scan…</Button>
                  <input ref={scan} type="file" accept="image/png,image/jpeg" className="sr-only" data-testid="scan-input"
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) verify(f) }} />
                </div>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Checked {dateTime(doc.checked_at)} by {doc.checked_by}.</p>
            )}

            {d.ocr && (
              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-medium">Order vs what the invoice says</h3>
                <Table data-testid="ocr-checks">
                  <TableHeader><TableRow><TableHead>Field</TableHead><TableHead>Order says</TableHead><TableHead>Invoice says (OCR)</TableHead><TableHead className="text-right">Match</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {d.ocr.checks.map((c) => (
                      <TableRow key={c.field}>
                        <TableCell className="font-medium">{c.field}</TableCell>
                        <TableCell><Mono>{c.expected}</Mono></TableCell>
                        <TableCell className={c.ok ? "" : "text-destructive"}><Mono>{c.found || "(not found)"}</Mono></TableCell>
                        <TableCell className="text-right">{c.ok ? <Pill tone="good"><CheckIcon className="size-3" /> yes</Pill> : <Pill tone="bad"><XIcon className="size-3" /> no</Pill>}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
                <dl className="divide-y rounded-lg border px-3">
                  <Field label="OCR engine">Tesseract.js (English), run on the server</Field>
                  <Field label="Read from">{d.ocr.source}</Field>
                  <Field label="Confidence">{d.ocr.confidence}%</Field>
                  <Field label="Time taken">{(d.ocr.ms / 1000).toFixed(2)} s</Field>
                  {ticket && <Field label="Ticket raised"><Link className="text-primary hover:underline" href={`/queue?ticket=${ticket}`}>{ticket}</Link></Field>}
                </dl>
                <details className="rounded-lg border p-3 text-sm">
                  <summary className="cursor-pointer font-medium">Raw text the OCR read</summary>
                  <pre className="mt-2 max-h-64 overflow-auto font-mono text-xs whitespace-pre-wrap text-muted-foreground" data-testid="ocr-text">{d.ocr.text}</pre>
                </details>
              </section>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  )
}
