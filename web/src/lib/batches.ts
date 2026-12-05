// Daily batch upload: validate -> (optionally) commit clean rows as orders and bad rows as tickets.

import type { DatabaseSync } from "node:sqlite"
import { audit, nextId } from "./db"
import { createInvoiceDocIfNeeded } from "./documents"
import { CITIES, COURIERS, slaDays } from "./reference"
import { createTicket } from "./tickets"
import { DAY, HOUR, iso } from "./util"
import { RULE_BOOK, validateBatch, type BatchReport, type CleanOrder } from "./validation"

export class BatchError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

/** Deterministic AWB from the order ID, so re-seeding gives the same tracking numbers. */
export function awbFor(orderId: string, courier: keyof typeof COURIERS) {
  let h = 2166136261
  for (const c of orderId) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  return COURIERS[courier].awb + String(h).padStart(10, "0").slice(0, 10)
}

export function insertCleanOrder(db: DatabaseSync, o: CleanOrder, source: string, now: Date) {
  // Batch rows carry only a date; treat the order as placed at 10:00 IST that day (or now, if earlier).
  const placed = Math.min(Date.parse(o.order_date + "T04:30:00Z"), now.getTime())
  const meta = CITIES[o.city]
  db.prepare(`INSERT INTO orders (order_id, order_date, customer_name, city, region, city_tier, pincode, category, quantity,
      unit_price, discount_pct, amount, payment_mode, courier, awb, status, shipped_at, promised_at, expected_at,
      delivered_at, source, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Placed', NULL, ?, NULL, NULL, ?, ?)`)
    .run(o.order_id, iso(placed), o.customer_name, o.city, meta.region, meta.tier, o.pincode, o.category, o.quantity,
      o.unit_price, o.discount_pct, o.amount, o.payment_mode, o.courier, awbFor(o.order_id, o.courier),
      iso(placed + slaDays(o.city) * DAY), source, iso(now))
}

const ruleName = (code: string) => RULE_BOOK.find((r) => r.code === code)?.name ?? code

export function ingestBatch(
  db: DatabaseSync,
  csvText: string,
  opts: { filename: string; actor: string; now: Date; commit: boolean },
): { batch_id: string | null; report: BatchReport; ticket_ids: string[] } {
  if (!csvText.trim()) throw new BatchError(400, "The file is empty")
  const existing = new Set((db.prepare("SELECT order_id FROM orders").all() as { order_id: string }[]).map((r) => r.order_id))
  const report = validateBatch(csvText, { now: opts.now, existingOrderIds: existing })
  if (report.missingColumns.length) {
    throw new BatchError(400, `Missing column(s): ${report.missingColumns.join(", ")}. Download the sample file for the expected header.`)
  }
  if (report.total === 0) throw new BatchError(400, "The file has a header but no rows")
  if (!opts.commit) return { batch_id: null, report, ticket_ids: [] }

  const at = iso(opts.now)
  const id = nextId(db, "BATCH", 1)
  db.prepare("INSERT INTO batches (id, filename, uploaded_at, uploaded_by, total, valid, invalid, auto_fixed, by_rule) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)")
    .run(id, opts.filename, at, opts.actor, report.total, report.valid, report.invalid, report.autoFixed, JSON.stringify(report.byRule))
  audit(db, at, opts.actor, "batch.uploaded", "batch", id,
    `${opts.filename}: ${report.total} rows, ${report.valid} accepted, ${report.invalid} held, ${report.autoFixed} auto-fixed`)

  const ticket_ids: string[] = []
  for (const r of report.rows) {
    if (r.order) {
      insertCleanOrder(db, r.order, id, opts.now)
      createInvoiceDocIfNeeded(db, r.order, at, "exact")
      continue
    }
    const first = r.errors[0]
    const qty = Number(r.raw.quantity) || 0
    const price = Number(String(r.raw.unit_price ?? "").replace(/[^\d.]/g, "")) || 0
    ticket_ids.push(createTicket(db, {
      type: "VALIDATION", rule_code: first.code, ref_id: id, row_no: r.row, order_id: null,
      priority: "P2", actor: opts.actor, created_at: at, amount: Math.round(qty * price),
      title: `${id} row ${r.row}: ${ruleName(first.code)}${r.raw.order_id ? ` (${r.raw.order_id})` : ""}`,
      detail: r.errors.map((e) => `${e.code} ${e.message}`).join("; "),
      raw_json: JSON.stringify(r.raw),
    }))
  }
  return { batch_id: id, report, ticket_ids }
}

export const HOURS = HOUR
