// Seller invoice check for high-value COD orders.
//
// Every COD order above RULES.invoiceCheckCodAbove needs the seller's invoice before it ships.
// The invoice image is read with OCR (Tesseract) and three fields are compared with the order:
// order reference, customer name and amount. All three must match, otherwise a DOCUMENT ticket
// is raised and the order stays on hold.

import type { DatabaseSync } from "node:sqlite"
import path from "node:path"
import { audit, nextId } from "./db"
import { LAST_NAMES, RULES } from "./reference"
import { createTicket } from "./tickets"
import { iso, round2 } from "./util"

export type InvoiceVariant = "exact" | "amount" | "name" | "ref"

export type DocRow = {
  id: string; order_id: string; invoice_no: string; billed_order_ref: string; billed_name: string
  billed_amount: number; status: "Pending" | "Verified" | "Mismatch"; ocr_json: string | null
  uploaded_at: string; checked_at: string | null; checked_by: string | null
}

export const needsInvoice = (o: { payment_mode: string; amount: number }) =>
  o.payment_mode === "COD" && o.amount > RULES.invoiceCheckCodAbove

/** What the seller printed. Variants other than "exact" simulate the mistakes sellers make. */
export function billedFields(o: { order_id: string; customer_name: string; amount: number }, variant: InvoiceVariant) {
  let ref = o.order_id, name = o.customer_name, amount = o.amount
  if (variant === "ref") ref = o.order_id.slice(0, -1) + String((Number(o.order_id.slice(-1)) + 3) % 10)
  if (variant === "name") {
    const [first, last] = o.customer_name.split(" ")
    name = `${first} ${LAST_NAMES[(LAST_NAMES.indexOf(last as (typeof LAST_NAMES)[number]) + 7) % LAST_NAMES.length]}`
  }
  if (variant === "amount") amount = round2(o.amount + 900)
  return { billed_order_ref: ref, billed_name: name, billed_amount: amount }
}

export function createInvoiceDocIfNeeded(
  db: DatabaseSync,
  o: { order_id: string; customer_name: string; amount: number; payment_mode: string },
  at: string,
  variant: InvoiceVariant,
): string | null {
  if (!needsInvoice(o)) return null
  const id = nextId(db, "DOC", 1)
  const invoiceNo = `KRP/2526/${id.slice(4)}`
  const b = billedFields(o, variant)
  db.prepare(`INSERT INTO documents (id, order_id, invoice_no, billed_order_ref, billed_name, billed_amount, status, uploaded_at)
      VALUES (?, ?, ?, ?, ?, ?, 'Pending', ?)`).run(id, o.order_id, invoiceNo, b.billed_order_ref, b.billed_name, b.billed_amount, at)
  return id
}

// ------------------------------------------------------------------ OCR
type Worker = { recognize: (img: Buffer) => Promise<{ data: { text: string; confidence: number } }> }
type G = typeof globalThis & { __ocrWorker?: Promise<Worker> }
const g = globalThis as G

async function getWorker(): Promise<Worker> {
  if (!g.__ocrWorker) {
    g.__ocrWorker = (async () => {
      const { createWorker } = await import("tesseract.js")
      const langPath = path.join(process.cwd(), "node_modules", "@tesseract.js-data", "eng", "4.0.0")
      return (await createWorker("eng", 1, { langPath, gzip: true, cacheMethod: "none" })) as unknown as Worker
    })()
  }
  return g.__ocrWorker
}

export type OcrFields = { invoice_no: string | null; order_ref: string | null; name: string | null; amount: number | null }

/** Pull the four fields out of the OCR text. Tolerates the usual OCR noise (extra spaces, O/0). */
export function parseInvoiceText(text: string): OcrFields {
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean)
  const orderRef = text.match(/ORD[-\s]?([0-9O]{6,8})/i)
  const inv = text.match(/KRP\s*\/\s*\d{4}\s*\/\s*\d+/i)
  const billIdx = lines.findIndex((l) => /bill(ed)?\s*to/i.test(l))
  const name = billIdx >= 0 ? (lines[billIdx].replace(/.*bill(ed)?\s*to\s*:?/i, "").trim() || lines[billIdx + 1] || null) : null
  const total = text.match(/total[^\d\n]*?([\d,]+\.\d{2})/i)
  return {
    invoice_no: inv ? inv[0].replace(/\s+/g, "") : null,
    order_ref: orderRef ? `ORD-${orderRef[1].replace(/O/g, "0")}` : null,
    name: name ? name.replace(/[^A-Za-z .]/g, "").replace(/\s+/g, " ").trim() : null,
    amount: total ? Number(total[1].replace(/,/g, "")) : null,
  }
}

export type Check = { field: string; expected: string; found: string; ok: boolean }

export function compareWithOrder(f: OcrFields, o: { order_id: string; customer_name: string; amount: number }): Check[] {
  const norm = (s: string | null) => (s ?? "").toLowerCase().replace(/\s+/g, " ").trim()
  return [
    { field: "Order reference", expected: o.order_id, found: f.order_ref ?? "(not readable)", ok: f.order_ref === o.order_id },
    { field: "Customer name", expected: o.customer_name, found: f.name ?? "(not readable)", ok: norm(f.name) === norm(o.customer_name) },
    {
      field: "Amount", expected: o.amount.toFixed(2), found: f.amount === null ? "(not readable)" : f.amount.toFixed(2),
      ok: f.amount !== null && Math.abs(f.amount - o.amount) <= 1,
    },
  ]
}

export async function verifyDocument(db: DatabaseSync, id: string, actor: string, now: Date, image?: Buffer) {
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocRow | undefined
  if (!doc) return { error: `Document ${id} not found`, status: 404 as const }
  const order = db.prepare("SELECT order_id, customer_name, amount, status FROM orders WHERE order_id = ?").get(doc.order_id) as
    { order_id: string; customer_name: string; amount: number; status: string }
  let png = image
  if (!png) {
    const { renderInvoicePng } = await import("./invoice-image")
    png = await renderInvoicePng(doc)
  }
  const started = Date.now()
  const worker = await getWorker()
  const { data } = await worker.recognize(png)
  const fields = parseInvoiceText(data.text)
  const checks = compareWithOrder(fields, order)
  const ok = checks.every((c) => c.ok)
  const at = iso(now)
  const ocr = { text: data.text, confidence: Math.round(data.confidence), fields, checks, ms: Date.now() - started, source: image ? "uploaded image" : "seller invoice" }

  db.exec("BEGIN")
  try {
    db.prepare("UPDATE documents SET status = ?, ocr_json = ?, checked_at = ?, checked_by = ? WHERE id = ?")
      .run(ok ? "Verified" : "Mismatch", JSON.stringify(ocr), at, actor, id)
    audit(db, at, actor, ok ? "document.verified" : "document.mismatch", "document", id,
      checks.filter((c) => !c.ok).map((c) => `${c.field}: expected ${c.expected}, found ${c.found}`).join("; ") || "all fields match")
    let ticket_id: string | null = null
    if (ok) {
      if (order.status === "Placed") db.prepare("UPDATE orders SET status = 'Packed' WHERE order_id = ?").run(order.order_id)
    } else {
      ticket_id = createTicket(db, {
        type: "DOCUMENT", rule_code: "DOC_MISMATCH", order_id: order.order_id, ref_id: id, priority: "P2", actor,
        created_at: at, amount: order.amount,
        title: `Invoice mismatch: ${order.order_id} (${checks.filter((c) => !c.ok).map((c) => c.field.toLowerCase()).join(", ")})`,
        detail: checks.filter((c) => !c.ok).map((c) => `${c.field}: order says "${c.expected}", invoice says "${c.found}"`).join("; "),
      })
    }
    db.exec("COMMIT")
    return { status: 200 as const, result: { document_id: id, outcome: ok ? "Verified" : "Mismatch", checks, ocr, ticket_id } }
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
}
