// COD reconciliation: did the courier pay back every rupee it collected in cash?
//
// The courier sends a remittance file (one line per delivered COD shipment). Each line is
// matched to an order by AWB. Results: Matched, Short paid, Excess paid, Unknown AWB, Duplicate
// (already paid in an earlier file), and Not remitted (we delivered it, the courier did not pay).
// Every gap becomes a RECON ticket with the amount at stake.

import type { DatabaseSync } from "node:sqlite"
import { audit, nextId } from "./db"
import { COURIERS } from "./reference"
import { createTicket } from "./tickets"
import { DAY, csvToObjects, iso, parseMoney, rng, round2, toCsv, ymd } from "./util"

const IST = 5.5 * 60 * 60 * 1000

export const RECON_COLUMNS = ["remittance_date", "courier", "awb", "cod_amount", "utr"] as const
/** COD collected on delivery is due from the courier 2 days later; we look back 10 days. */
export const CYCLE = { lagDays: 2, lookbackDays: 10 }

export class ReconError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

type O = { order_id: string; awb: string; courier: string; amount: number; delivered_at: string; payment_mode: string; status: string }

const alreadyRemitted = (db: DatabaseSync) =>
  new Set((db.prepare("SELECT order_id FROM recon_lines WHERE status IN ('Matched','Short paid','Excess paid') AND order_id IS NOT NULL")
    .all() as { order_id: string }[]).map((r) => r.order_id))

function dueOrders(db: DatabaseSync, now: Date, couriers?: string[]): O[] {
  const from = iso(now.getTime() - CYCLE.lookbackDays * DAY), to = iso(now.getTime() - CYCLE.lagDays * DAY)
  const done = alreadyRemitted(db)
  return (db.prepare(`SELECT order_id, awb, courier, amount, delivered_at, payment_mode, status FROM orders
      WHERE payment_mode = 'COD' AND status = 'Delivered' AND delivered_at BETWEEN ? AND ? ORDER BY delivered_at`)
    .all(from, to) as O[]).filter((o) => !done.has(o.order_id) && (!couriers || couriers.includes(o.courier)))
}

/** A realistic remittance file for today, with a few deliberate problems for the demo. */
export function sampleRemittanceCsv(db: DatabaseSync, now: Date): string {
  const day = ymd(now.getTime() + IST) // the IST calendar day, same as the file name (API-BUG-01)
  const r = rng(Number(day.replace(/-/g, "")))
  const due = dueOrders(db, now)
  const lines: Record<string, string | number>[] = []
  due.forEach((o, i) => {
    if (i % 9 === 4) return // not remitted
    let amt = o.amount
    // short paid: never more than 40% of the order, so the courier never "pays" a negative amount (QA-BUG-16)
    if (i % 11 === 2) amt = round2(o.amount - Math.min(r.int(1, 12) * 100, Math.round(o.amount * 0.4)))
    if (i === 7) amt = round2(o.amount + 500) // excess
    lines.push({ remittance_date: day, courier: o.courier, awb: o.awb, cod_amount: amt.toFixed(2), utr: `UTR${day.replace(/-/g, "")}${String(1000 + i)}` })
  })
  const anyCourier = (due[0]?.courier ?? "Delhivery") as keyof typeof COURIERS
  lines.push({ remittance_date: day, courier: anyCourier, awb: `${COURIERS[anyCourier].awb}9${String(r.int(100000000, 999999999))}`, cod_amount: "1499.00", utr: `UTR${day.replace(/-/g, "")}9999` })
  return toCsv(lines, [...RECON_COLUMNS])
}

export function reconcile(db: DatabaseSync, csvText: string, opts: { filename: string; actor: string; now: Date }) {
  const rows = csvToObjects(csvText)
  if (!rows.length) throw new ReconError(400, "The file has no rows")
  const missing = ["awb", "cod_amount", "courier"].filter((c) => !(c in rows[0]))
  if (missing.length) throw new ReconError(400, `Missing column(s): ${missing.join(", ")}`)

  const at = iso(opts.now)
  const runId = nextId(db, "RECON", 1)
  const done = alreadyRemitted(db)
  const byAwb = db.prepare("SELECT order_id, awb, courier, amount, delivered_at, payment_mode, status FROM orders WHERE awb = ?")
  type Line = { awb: string | null; order_id: string | null; courier: string; expected: number; remitted: number; status: string }
  const lines: Line[] = []
  const seenInFile = new Set<string>()

  // A payment line must say how much was paid, and it cannot be negative (QA-BUG-16). Reject the whole file,
  // like a missing column, so a broken file is fixed at the courier instead of being half-counted.
  rows.forEach((row, i) => {
    const v = parseMoney(row.cod_amount ?? "")
    if (v === null || v < 0) {
      throw new ReconError(400, `Line ${i + 1}: cod_amount "${row.cod_amount ?? ""}" is not an amount of 0 or more`)
    }
  })

  for (const row of rows) {
    const remitted = parseMoney(row.cod_amount ?? "") ?? 0
    const o = byAwb.get(row.awb) as O | undefined
    if (!o || o.payment_mode !== "COD") {
      lines.push({ awb: row.awb, order_id: null, courier: row.courier, expected: 0, remitted, status: "Unknown AWB" }); continue
    }
    if (done.has(o.order_id) || seenInFile.has(o.order_id)) {
      lines.push({ awb: o.awb, order_id: o.order_id, courier: o.courier, expected: o.amount, remitted, status: "Duplicate" }); continue
    }
    seenInFile.add(o.order_id)
    const diff = round2(remitted - o.amount)
    lines.push({
      awb: o.awb, order_id: o.order_id, courier: o.courier, expected: o.amount, remitted,
      status: Math.abs(diff) <= 1 ? "Matched" : diff < 0 ? "Short paid" : "Excess paid",
    })
  }
  const couriers = [...new Set(rows.map((r) => r.courier))]
  for (const o of dueOrders(db, opts.now, couriers)) {
    if (!seenInFile.has(o.order_id)) lines.push({ awb: o.awb, order_id: o.order_id, courier: o.courier, expected: o.amount, remitted: 0, status: "Not remitted" })
  }

  const count = (s: string) => lines.filter((l) => l.status === s).length
  const expectedTotal = round2(lines.filter((l) => l.status !== "Unknown AWB" && l.status !== "Duplicate").reduce((s, l) => s + l.expected, 0))
  const remittedTotal = round2(lines.reduce((s, l) => s + l.remitted, 0))
  db.prepare(`INSERT INTO recon_runs (id, filename, uploaded_at, uploaded_by, lines, matched, short_paid, excess_paid, not_remitted, unknown, expected_total, remitted_total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(runId, opts.filename, at, opts.actor, rows.length, count("Matched"), count("Short paid"), count("Excess paid"),
      count("Not remitted"), count("Unknown AWB"), expectedTotal, remittedTotal)
  const ins = db.prepare("INSERT INTO recon_lines (run_id, awb, order_id, courier, expected, remitted, status) VALUES (?, ?, ?, ?, ?, ?, ?)")
  const ticket_ids: string[] = []
  const CODE: Record<string, string> = { "Short paid": "RECON_SHORT", "Excess paid": "RECON_EXCESS", "Not remitted": "RECON_MISSING", "Unknown AWB": "RECON_UNKNOWN" }
  for (const l of lines) {
    ins.run(runId, l.awb, l.order_id, l.courier, l.expected, l.remitted, l.status)
    if (!CODE[l.status]) continue
    // Still missing from an earlier run? Keep the one open ticket instead of opening another.
    if (l.order_id && db.prepare("SELECT 1 FROM tickets WHERE order_id = ? AND rule_code = ? AND status != 'Resolved'").get(l.order_id, CODE[l.status])) continue
    const gap = l.status === "Unknown AWB" ? l.remitted : Math.abs(round2(l.expected - l.remitted))
    ticket_ids.push(createTicket(db, {
      type: "RECON", rule_code: CODE[l.status], order_id: l.order_id, ref_id: runId, actor: opts.actor, created_at: at,
      // Excess paid below ₹10,000: the money is already with us, so it can wait (P3).
      priority: gap >= 10000 ? "P1" : l.status === "Excess paid" ? "P3" : "P2", amount: gap,
      title: `COD ${l.status.toLowerCase()}: ${l.order_id ?? l.awb} (${l.courier}) ₹${Math.round(gap).toLocaleString("en-IN")}`,
      detail: l.status === "Unknown AWB"
        ? `AWB ${l.awb} is not one of our COD shipments, but ${l.courier} remitted ₹${l.remitted}.`
        : `Collected ₹${l.expected.toFixed(2)} on delivery, courier remitted ₹${l.remitted.toFixed(2)} (AWB ${l.awb}).`,
    }))
  }
  audit(db, at, opts.actor, "recon.uploaded", "recon", runId,
    `${opts.filename}: ${rows.length} lines, ${count("Matched")} matched, gap ₹${Math.round(expectedTotal - remittedTotal)}`)
  return { run_id: runId, lines, ticket_ids, summary: { lines: rows.length, matched: count("Matched"), short_paid: count("Short paid"), excess_paid: count("Excess paid"), not_remitted: count("Not remitted"), unknown: count("Unknown AWB"), duplicate: count("Duplicate"), expected_total: expectedTotal, remitted_total: remittedTotal } }
}
