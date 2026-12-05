// Demo data. Everything is simulated, generated relative to "now" so the desk always looks live.
//
//  1. history_orders: the 5,941 cleaned 2025 orders from last-mile-insights (for Insights).
//  2. ~650 live orders over the last 14 days, moved through Placed -> ... -> Delivered by a
//     simple courier model (same transit times as the 2025 generator, incl. India Post's delays).
//  3. Yesterday's seller batch, uploaded through the REAL validator (ingestBatch).
//  4. Invoice documents for high-value COD orders; older ones already checked.
//  5. SLA history, then the REAL SLA watch for today, then some tickets already being worked.

import type { DatabaseSync } from "node:sqlite"
import fs from "node:fs"
import path from "node:path"
import { audit } from "./db"
import { ingestBatch, awbFor } from "./batches"
import { reconcile, sampleRemittanceCsv } from "./recon"
import { billedFields, createInvoiceDocIfNeeded, needsInvoice, type InvoiceVariant } from "./documents"
import {
  AGENTS, CATEGORIES, CITIES, COURIERS, FIRST_NAMES, LAST_NAMES, PAYMENTS, RULES, slaDays,
  type Category, type City, type Courier, type Payment,
} from "./reference"
import { createTicket, RESOLUTION_CODES, runSlaWatch, type TicketType } from "./tickets"
import { DAY, HOUR, csvToObjects, iso, rng, round2, toCsv, ymd, type Rng } from "./util"
import { BATCH_COLUMNS } from "./validation"

const IST = 5.5 * HOUR
export const istMidnight = (ms: number) => Math.floor((ms + IST) / DAY) * DAY - IST
const mmdd = (ms: number) => ymd(ms + IST).slice(5).replace("-", "")

type Gen = {
  order_id: string; order_ms: number; customer_name: string; city: City; pincode: string; category: Category
  quantity: number; unit_price: number; discount_pct: number; amount: number; payment_mode: Payment; courier: Courier
}

function makeGen(r: Rng, order_id: string, order_ms: number): Gen {
  const city = r.weighted(CITIES)
  const category = r.weighted(CATEGORIES)
  const c = CATEGORIES[category]
  const unit_price = Math.max(c.lo, Math.round((c.lo + Math.pow(r.next(), 2.2) * (c.hi - c.lo)) / 10) * 10 - 1)
  const quantity = r.pick([1, 1, 1, 1, 2, 2, 3, 4])
  const discount_pct = r.pick([0, 0, 5, 10, 15, 20])
  const amount = round2(unit_price * quantity * (1 - discount_pct / 100))
  const drawn: Payment = r.weighted(PAYMENTS)
  return {
    order_id, order_ms, city, category, unit_price, quantity, discount_pct,
    customer_name: `${r.pick(FIRST_NAMES)} ${r.pick(LAST_NAMES)}`,
    pincode: CITIES[city].pin + String(r.int(1, 99)).padStart(3, "0"),
    // Same rule as R12 in the validator: no cash on delivery above the COD limit (bug QA-BUG-03).
    payment_mode: drawn === "COD" && amount > RULES.codLimit ? "UPI" : drawn,
    courier: r.weighted(COURIERS),
    amount,
  }
}

/** Courier model: where is this order now? */
function progress(r: Rng, g: Gen, now: number, readyAt: number) {
  const shipped = Math.max(g.order_ms + r.pick([3, 8, 20, 26, 30, 44, 50]) * HOUR, readyAt + 2 * HOUR)
  if (shipped > now) return { status: now - g.order_ms > 4 * HOUR ? "Packed" : "Placed", shipped_at: null, expected_at: null, delivered_at: null }
  const meta = CITIES[g.city]
  const noise = -0.55 * (Math.log(1 - r.next()) + Math.log(1 - r.next()))
  let transit = Math.max(1, Math.round(COURIERS[g.courier].transit + (meta.tier === 2 ? 1 : 0) + (meta.region === "East" ? 0.8 : 0) + noise - 1.1))
  if (r.chance(0.04)) transit += 3 // stuck at a hub
  const expected = shipped + transit * DAY + r.int(-4, 6) * HOUR
  if (expected <= now) return { status: r.chance(0.06) ? "Returned" : "Delivered", shipped_at: shipped, expected_at: expected, delivered_at: expected }
  return { status: expected - now < 10 * HOUR ? "Out for delivery" : "In transit", shipped_at: shipped, expected_at: expected, delivered_at: null }
}

function insertGen(db: DatabaseSync, g: Gen, p: ReturnType<typeof progress>, source: string, createdAt: number) {
  const meta = CITIES[g.city]
  db.prepare(`INSERT INTO orders (order_id, order_date, customer_name, city, region, city_tier, pincode, category, quantity,
      unit_price, discount_pct, amount, payment_mode, courier, awb, status, shipped_at, promised_at, expected_at, delivered_at, source, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(g.order_id, iso(g.order_ms), g.customer_name, g.city, meta.region, meta.tier, g.pincode, g.category, g.quantity,
      g.unit_price, g.discount_pct, g.amount, g.payment_mode, g.courier, awbFor(g.order_id, g.courier), p.status,
      p.shipped_at ? iso(p.shipped_at) : null, iso(g.order_ms + slaDays(g.city) * DAY),
      p.expected_at ? iso(p.expected_at) : null, p.delivered_at ? iso(p.delivered_at) : null, source, iso(createdAt))
}

/** Close a ticket in the past (seed history only; live changes go through applyAction). */
function closeAt(db: DatabaseSync, id: string, type: TicketType, owner: string, startedAt: number, resolvedAt: number, r: Rng, note: string) {
  const code = r.pick(RESOLUTION_CODES[type].slice(0, 2))
  db.prepare(`UPDATE tickets SET status = 'Resolved', owner = ?, started_at = ?, resolved_at = ?, resolution_code = ?, resolution_note = ?,
      submitted_by = ?, approved_by = CASE WHEN needs_approval = 1 THEN 'Divya N (Team Lead)' ELSE NULL END WHERE id = ?`)
    .run(owner, iso(startedAt), iso(resolvedAt), code, note, owner, id)
  audit(db, iso(startedAt), owner, "ticket.started", "ticket", id)
  audit(db, iso(resolvedAt), owner, "ticket.resolved", "ticket", id, `${code}: ${note}`)
}

// ------------------------------------------------------------------ messy batch rows
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const BAD_CITY_SPELLING: Partial<Record<City, string>> = { Bengaluru: "bangalore", Mumbai: "Bombay", Kolkata: "Calcutta", Chennai: "Madras", Delhi: "New Delhi" }

function batchRow(r: Rng, g: Gen, messy: boolean): Record<string, string> {
  const d = ymd(g.order_ms + IST)
  const [y, m, dd] = d.split("-")
  let date = d, city: string = g.city, price = String(g.unit_price), pay: string = g.payment_mode
  if (messy && r.chance(0.3)) date = r.chance(0.5) ? `${dd}/${m}/${y}` : `${dd}-${MON[+m - 1]}-${y}`
  if (messy && BAD_CITY_SPELLING[g.city] && r.chance(0.35)) city = BAD_CITY_SPELLING[g.city]!
  if (messy && r.chance(0.2)) price = `₹${g.unit_price.toLocaleString("en-IN")}.00`
  if (messy && g.payment_mode === "COD" && r.chance(0.5)) pay = r.pick(["cod", "Cash on Delivery", "C.O.D"])
  return {
    order_id: g.order_id, order_date: date, customer_name: g.customer_name, city, pincode: g.pincode, category: g.category,
    quantity: String(g.quantity), unit_price: price, discount_pct: String(g.discount_pct), payment_mode: pay, courier: g.courier,
  }
}

/** Rows that each break one rule, so every rule shows up in the demo. */
function badRows(r: Rng, prefix: string, dayMs: number, existingId: string | null, which: string[]): Record<string, string>[] {
  const base = (n: number) => batchRow(r, makeGen(r, `${prefix}${90 + n}`, dayMs), false)
  const today = ymd(dayMs + IST)
  const year = today.slice(0, 4)
  const rows: Record<string, Record<string, string>> = {
    R01: { ...base(0), customer_name: "" },
    R02: { ...base(1), order_id: existingId ?? `${prefix}01` },
    R03: { ...base(2), order_date: `31/02/${year}` },
    R04: { ...base(3), order_date: ymd(dayMs + IST + 3 * DAY) },
    R05: { ...base(4), order_date: ymd(dayMs + IST - 41 * DAY) },
    R06: { ...base(5), quantity: "0" },
    R07: { ...base(6), unit_price: "TBD" },
    R08: { ...base(7), city: "Shimla", pincode: "171001" },
    R09: { ...base(8), city: "Chennai", pincode: "560034" },
    R10: { ...base(9), courier: "Shadowfax" },
    R11: { ...base(10), payment_mode: "EMI" },
    R12: { ...base(11), category: "Electronics", unit_price: "15499", quantity: "4", discount_pct: "0", payment_mode: "COD" },
  }
  return which.map((k) => rows[k])
}

/** Today's sample seller file: 40 good-but-messy rows + one bad row per rule. Same file all day. */
export function sampleBatchCsv(db: DatabaseSync, now: Date): string {
  const day = istMidnight(now.getTime())
  const r = rng(Number(ymd(day + IST).replace(/-/g, "")))
  const prefix = `ORD-7${mmdd(day)}`
  const good = Array.from({ length: 40 }, (_, i) => batchRow(r, makeGen(r, `${prefix}${String(i + 1).padStart(2, "0")}`, day + 9 * HOUR), true))
  const existing = (db.prepare("SELECT order_id FROM orders WHERE source LIKE 'BATCH-%' ORDER BY order_id LIMIT 1").get() as { order_id?: string } | undefined)?.order_id ?? null
  const bad = badRows(r, prefix, day + 9 * HOUR, existing, ["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09", "R10", "R11", "R12"])
  const rows = [...good.slice(0, 20), ...bad.slice(0, 6), ...good.slice(20), ...bad.slice(6)]
  return toCsv(rows, [...BATCH_COLUMNS])
}

// ------------------------------------------------------------------ main
export function seedAll(db: DatabaseSync, nowDate: Date) {
  const now = nowDate.getTime()
  const r = rng(20251112)
  db.exec("BEGIN")
  try {
    loadHistory(db)

    // 2. live orders, last 14 days
    const times: number[] = []
    for (let d = 13; d >= 0; d--) {
      const start = istMidnight(now - d * DAY)
      const n = r.int(38, 54)
      for (let i = 0; i < n; i++) {
        // Most orders come in 8am-midnight; about 1 in 8 is placed at night.
        const t = start + (r.chance(0.12) ? r.next() * 8 : 8 + r.next() * 16) * HOUR
        if (t < now - 10 * 60_000) times.push(t)
      }
    }
    times.sort((a, b) => a - b)
    const gens = times.map((t, i) => makeGen(r, `ORD-${500001 + i}`, t))

    const pendingDocs: { g: Gen; at: number; variant: InvoiceVariant }[] = []
    // Fixed rotation so the queue always shows each kind of seller mistake next to clean invoices.
    const VARIANTS: InvoiceVariant[] = ["exact", "amount", "exact", "name", "exact", "ref", "exact"]
    const decidedDocs: { g: Gen; at: number; checked: number; mismatch: boolean; fixed: number }[] = []
    for (const g of gens) {
      if (r.chance(g.payment_mode === "COD" ? 0.07 : 0.03) && now - g.order_ms > 3 * HOUR) {
        insertGen(db, g, { status: "Cancelled", shipped_at: null, expected_at: null, delivered_at: null }, "seed", g.order_ms)
        continue
      }
      let readyAt = g.order_ms
      if (needsInvoice(g)) {
        const at = g.order_ms + HOUR
        if (at > now) { insertGen(db, g, { status: "Placed", shipped_at: null, expected_at: null, delivered_at: null }, "seed", g.order_ms); continue }
        if (now - at < 48 * HOUR) {
          const variant = VARIANTS[pendingDocs.length % VARIANTS.length]
          pendingDocs.push({ g, at, variant })
          // Held at Placed: the invoice is not verified yet, so it cannot be packed or shipped.
          insertGen(db, g, { status: "Placed", shipped_at: null, expected_at: null, delivered_at: null }, "seed", g.order_ms)
          continue
        }
        const checked = at + r.int(1, 5) * HOUR
        const mismatch = r.chance(0.18)
        const fixed = mismatch ? checked + r.int(2, 7) * HOUR : checked
        decidedDocs.push({ g, at, checked, mismatch, fixed })
        readyAt = fixed
      }
      insertGen(db, g, progress(r, g, now, readyAt), "seed", g.order_ms)
    }

    // 4. documents
    for (const p of pendingDocs) createInvoiceDocIfNeeded(db, p.g, iso(p.at), p.variant)
    for (const d of decidedDocs) {
      // The stored invoice is the final (correct) one; the earlier wrong one lives on in the ticket.
      const docId = createInvoiceDocIfNeeded(db, d.g, iso(d.at), "exact")!
      const agent = r.pick(AGENTS)
      if (d.mismatch) {
        const b = billedFields(d.g, "amount")
        const t = createTicket(db, {
          type: "DOCUMENT", rule_code: "DOC_MISMATCH", order_id: d.g.order_id, ref_id: docId, priority: "P2", actor: agent,
          created_at: iso(d.checked), amount: d.g.amount, title: `Invoice mismatch: ${d.g.order_id} (amount)`,
          detail: `Amount: order says "${d.g.amount.toFixed(2)}", invoice says "${b.billed_amount.toFixed(2)}"`,
        })
        closeAt(db, t, "DOCUMENT", agent, d.checked + 20 * 60_000, d.fixed, r, "Seller sent a corrected invoice; amount now matches the order.")
      }
      db.prepare("UPDATE documents SET status = 'Verified', checked_at = ?, checked_by = ?, ocr_json = ? WHERE id = ?")
        .run(iso(d.fixed), agent, JSON.stringify({ source: "seed", note: "Checked before this demo started" }), docId)
      audit(db, iso(d.fixed), agent, "document.verified", "document", docId, d.mismatch ? "after corrected invoice" : "all fields match")
    }

    // 3. yesterday's seller batch through the real validator
    const yStart = istMidnight(now - DAY)
    const upload = yStart + 10.25 * HOUR
    if (upload < now) {
      const prefix = `ORD-6${mmdd(yStart)}`
      const good = Array.from({ length: 46 }, (_, i) => makeGen(r, `${prefix}${String(i + 1).padStart(2, "0")}`, yStart + (r.int(0, 9) + r.next()) * HOUR))
      const rows = good.map((g) => batchRow(r, g, true))
      const bad = badRows(r, prefix, yStart, `${prefix}05`, ["R01", "R02", "R03", "R06", "R08", "R09", "R10", "R11", "R12"])
      const csv = toCsv([...rows.slice(0, 23), ...bad.slice(0, 4), ...rows.slice(23), ...bad.slice(4)], [...BATCH_COLUMNS])
      const res = ingestBatch(db, csv, { filename: `kaveri_orders_${ymd(yStart + IST)}.csv`, actor: "Priya K", now: new Date(upload), commit: true })
      // Move the accepted orders forward in time like the rest.
      for (const g of good) {
        const exists = db.prepare("SELECT order_date FROM orders WHERE order_id = ?").get(g.order_id) as { order_date: string } | undefined
        if (!exists) continue
        const gg = { ...g, order_ms: Date.parse(exists.order_date) }
        let readyAt = gg.order_ms
        const doc = db.prepare("SELECT id FROM documents WHERE order_id = ?").get(g.order_id) as { id: string } | undefined
        if (doc) {
          readyAt = upload + r.int(1, 3) * HOUR
          db.prepare("UPDATE documents SET status = 'Verified', checked_at = ?, checked_by = 'Priya K', ocr_json = ? WHERE id = ?")
            .run(iso(readyAt), JSON.stringify({ source: "seed", note: "Checked before this demo started" }), doc.id)
        }
        const p = progress(r, gg, now, readyAt)
        db.prepare("UPDATE orders SET status = ?, shipped_at = ?, expected_at = ?, delivered_at = ? WHERE order_id = ?")
          .run(p.status, p.shipped_at ? iso(p.shipped_at) : null, p.expected_at ? iso(p.expected_at) : null, p.delivered_at ? iso(p.delivered_at) : null, g.order_id)
      }
      res.ticket_ids.forEach((id, i) => {
        if (i % 3 === 2) return // still open
        const agent = r.pick(AGENTS)
        const start = upload + r.int(10, 90) * 60_000
        closeAt(db, id, "VALIDATION", agent, start, Math.min(now - 5 * 60_000, start + r.int(1, 5) * HOUR), r,
          "Called the seller, row corrected and sent again in the afternoon file.")
      })
    }

    // 3b. past COD remittance files (6 and 3 days ago), through the real reconciliation
    for (const back of [6, 3]) {
      const at = new Date(istMidnight(now - back * DAY) + 11 * HOUR)
      const run = reconcile(db, sampleRemittanceCsv(db, at), { filename: `cod_remittance_${ymd(at.getTime() + IST)}.csv`, actor: "Priya S", now: at })
      run.ticket_ids.forEach((id, i) => {
        if (back === 3 && i % 2 === 0) return // some still open
        const agent = r.pick(AGENTS)
        const start = at.getTime() + r.int(30, 180) * 60_000
        const type = "RECON" as TicketType
        const t = db.prepare("SELECT rule_code, needs_approval FROM tickets WHERE id = ?").get(id) as { rule_code: string; needs_approval: number }
        const note = t.rule_code === "RECON_UNKNOWN" ? "AWB belongs to another seller; courier asked to reverse the credit."
          : t.rule_code === "RECON_EXCESS" ? "Excess adjusted against the next remittance cycle, confirmed by courier finance."
          : "Courier finance confirmed the short amount; paid in the next cycle with UTR shared on mail."
        closeAt(db, id, type, agent, start, Math.min(now - 30 * 60_000, start + r.int(4, 30) * HOUR), r, note)
      })
    }

    // 5a. SLA history: late deliveries of the last 5 days had breach tickets
    const late = db.prepare(`SELECT order_id, courier, city, amount, promised_at, delivered_at FROM orders
        WHERE status IN ('Delivered','Returned') AND delivered_at > promised_at AND promised_at > ?`).all(iso(now - 5 * DAY)) as
      { order_id: string; courier: string; city: string; amount: number; promised_at: string; delivered_at: string }[]
    for (const o of late) {
      const created = Date.parse(o.promised_at)
      const id = createTicket(db, {
        type: "SLA", rule_code: "SLA_BREACH", order_id: o.order_id, amount: o.amount, actor: "System", created_at: o.promised_at,
        priority: "P1", title: `SLA breached: ${o.order_id} (${o.courier}, ${o.city})`, detail: `Promised by ${o.promised_at.slice(0, 16)}Z, not delivered in time.`,
      })
      if (r.chance(0.55)) {
        const agent = r.pick(AGENTS)
        const start = created + r.int(20, 120) * 60_000
        const end = Math.min(Date.parse(o.delivered_at), start + r.int(1, 6) * HOUR)
        if (end > start) closeAt(db, id, "SLA", agent, start, end, r, `Escalated to ${o.courier} hub; customer told the new delivery date.`)
      }
    }

    // 5b. today's SLA watch (real logic), then auto-close for delivered orders
    runSlaWatch(db, nowDate)

    // 5c. some open tickets are already being worked
    const open = db.prepare("SELECT id, created_at, needs_approval, type FROM tickets WHERE status = 'Open' ORDER BY created_at").all() as
      { id: string; created_at: string; needs_approval: number; type: TicketType }[]
    let pendingDone = false
    open.forEach((t, i) => {
      const age = now - Date.parse(t.created_at)
      if (age < 40 * 60_000) return
      const roll = r.next()
      const agent = i % 5 === 0 ? "Mahima R" : r.pick(AGENTS)
      const start = Date.parse(t.created_at) + Math.min(age - 60_000, r.int(15, 120) * 60_000)
      if (roll < 0.38) {
        db.prepare("UPDATE tickets SET status = 'In progress', owner = ?, started_at = ? WHERE id = ?").run(agent, iso(start), t.id)
        audit(db, iso(start), agent, "ticket.started", "ticket", t.id)
        if (!pendingDone && t.needs_approval === 1 && agent !== "Mahima R") {
          const sub = Math.min(now - 60_000, start + 45 * 60_000)
          const code = RESOLUTION_CODES[t.type][0]
          db.prepare("UPDATE tickets SET status = 'Pending approval', resolution_code = ?, resolution_note = ?, submitted_by = ? WHERE id = ?")
            .run(code, "Confirmed with the courier hub manager; waiting for team lead sign-off.", agent, t.id)
          audit(db, iso(sub), agent, "ticket.submitted_for_approval", "ticket", t.id, code)
          pendingDone = true
        }
      } else if (roll < 0.45) {
        db.prepare("UPDATE tickets SET status = 'Escalated', priority = 'P1', owner = ?, started_at = ?, resolution_note = ? WHERE id = ?")
          .run(agent, iso(start), "No response from courier hub in 2 hours, escalated to team lead.", t.id)
        audit(db, iso(start), agent, "ticket.escalated", "ticket", t.id, "No response from courier hub in 2 hours")
      }
    })

    db.prepare("INSERT INTO meta (key, value) VALUES ('seeded_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(iso(now))
    audit(db, iso(now), "System", "demo.seeded", "system", "demo", `${gens.length} live orders generated`)
    db.exec("COMMIT")
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
}

function loadHistory(db: DatabaseSync) {
  const file = path.join(process.cwd(), "data", "orders_2025.csv")
  if (!fs.existsSync(file)) return
  const rows = csvToObjects(fs.readFileSync(file, "utf8"))
  const cols = Object.keys(rows[0])
  const ins = db.prepare(`INSERT INTO history_orders (${cols.join(",")}) VALUES (${cols.map(() => "?").join(",")})`)
  for (const row of rows) ins.run(...cols.map((c) => (row[c] === "" ? null : row[c])))
}
