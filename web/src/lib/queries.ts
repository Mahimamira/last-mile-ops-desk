// Read queries shared by the pages (server components) and the JSON API, so both always agree.
import type { DatabaseSync } from "node:sqlite"
import { z } from "zod"
import { TICKET_STATUSES, TICKET_TYPES, type Ticket } from "./tickets"
import type { DocRow } from "./documents"

export const ORDER_STATUSES = ["Placed", "Packed", "In transit", "Out for delivery", "Delivered", "Returned", "Cancelled"] as const

export type OrderRow = {
  order_id: string; order_date: string; customer_name: string; city: string; region: string; city_tier: number; pincode: string
  category: string; quantity: number; unit_price: number; discount_pct: number; amount: number; payment_mode: string
  courier: string; awb: string | null; status: string; shipped_at: string | null; promised_at: string; expected_at: string | null
  delivered_at: string | null; source: string; created_at: string
}

const optional = <T extends z.ZodTypeAny>(s: T) => z.preprocess((v) => (v === "" || v === null ? undefined : v), s.optional())

export const orderFilter = z.object({
  status: optional(z.enum(ORDER_STATUSES)),
  courier: optional(z.string().max(40)),
  payment: optional(z.string().max(20)),
  q: optional(z.string().max(60)),
  late: optional(z.enum(["1", "0"])),
  limit: optional(z.coerce.number().int().min(1).max(1000)),
  offset: optional(z.coerce.number().int().min(0)),
})

export function listOrders(db: DatabaseSync, f: z.infer<typeof orderFilter>, now = new Date()) {
  const where: string[] = [], p: (string | number)[] = []
  if (f.status) { where.push("status = ?"); p.push(f.status) }
  if (f.courier) { where.push("courier = ?"); p.push(f.courier) }
  if (f.payment) { where.push("payment_mode = ?"); p.push(f.payment) }
  if (f.q) { where.push("(order_id LIKE ? OR customer_name LIKE ? OR awb LIKE ? OR city LIKE ?)"); const like = `%${f.q}%`; p.push(like, like, like, like) }
  if (f.late === "1") { where.push("(COALESCE(delivered_at, ?) > promised_at AND status != 'Cancelled')"); p.push(now.toISOString()) }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : ""
  const total = (db.prepare(`SELECT COUNT(*) n FROM orders ${w}`).get(...p) as { n: number }).n
  const rows = db.prepare(`SELECT * FROM orders ${w} ORDER BY order_date DESC LIMIT ? OFFSET ?`).all(...p, f.limit ?? 200, f.offset ?? 0) as OrderRow[]
  return { total, rows }
}

export function orderDetail(db: DatabaseSync, id: string) {
  const order = db.prepare("SELECT * FROM orders WHERE order_id = ?").get(id) as OrderRow | undefined
  if (!order) return null
  const tickets = db.prepare("SELECT id, type, rule_code, title, status, priority, owner, created_at, resolved_at FROM tickets WHERE order_id = ? ORDER BY created_at").all(id)
  const documents = db.prepare("SELECT id, invoice_no, status, uploaded_at, checked_at, checked_by FROM documents WHERE order_id = ?").all(id)
  const recon = db.prepare("SELECT run_id, expected, remitted, status FROM recon_lines WHERE order_id = ? ORDER BY run_id").all(id)
  return { order, tickets, documents, recon }
}

export const ticketFilter = z.object({
  type: optional(z.enum(TICKET_TYPES)),
  status: optional(z.union([z.enum(TICKET_STATUSES), z.literal("open")])),
  owner: optional(z.string().max(40)),
  priority: optional(z.enum(["P1", "P2", "P3"])),
  q: optional(z.string().max(60)),
  limit: optional(z.coerce.number().int().min(1).max(1000)),
})

export function listTickets(db: DatabaseSync, f: z.infer<typeof ticketFilter>) {
  const where: string[] = [], p: (string | number)[] = []
  if (f.type) { where.push("type = ?"); p.push(f.type) }
  if (f.status === "open") where.push("status != 'Resolved'")
  else if (f.status) { where.push("status = ?"); p.push(f.status) }
  if (f.owner === "unassigned") where.push("owner IS NULL")
  else if (f.owner) { where.push("owner = ?"); p.push(f.owner) }
  if (f.priority) { where.push("priority = ?"); p.push(f.priority) }
  if (f.q) { where.push("(id LIKE ? OR title LIKE ? OR order_id LIKE ?)"); const like = `%${f.q}%`; p.push(like, like, like) }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : ""
  return db.prepare(`SELECT * FROM tickets ${w}
      ORDER BY CASE status WHEN 'Resolved' THEN 1 ELSE 0 END, due_at LIMIT ?`).all(...p, f.limit ?? 500) as Ticket[]
}

export function ticketDetail(db: DatabaseSync, id: string) {
  const ticket = db.prepare("SELECT * FROM tickets WHERE id = ?").get(id) as Ticket | undefined
  if (!ticket) return null
  const history = db.prepare("SELECT at, actor, action, detail FROM audit_log WHERE entity = 'ticket' AND entity_id = ? ORDER BY at, id").all(id)
  const order = ticket.order_id ? db.prepare("SELECT order_id, customer_name, city, courier, awb, status, amount, payment_mode, promised_at, delivered_at FROM orders WHERE order_id = ?").get(ticket.order_id) : null
  return { ticket, history, order, raw: ticket.raw_json ? JSON.parse(ticket.raw_json) : null }
}

export type DocListRow = DocRow & { customer_name: string; amount: number; order_status: string; city: string }

export function listDocuments(db: DatabaseSync) {
  return db.prepare(`SELECT d.*, o.customer_name, o.amount, o.status order_status, o.city FROM documents d
      JOIN orders o ON o.order_id = d.order_id
      ORDER BY CASE d.status WHEN 'Pending' THEN 0 WHEN 'Mismatch' THEN 1 ELSE 2 END, d.uploaded_at DESC`).all() as DocListRow[]
}

export type BatchRow = {
  id: string; filename: string; uploaded_at: string; uploaded_by: string; total: number; valid: number; invalid: number
  auto_fixed: number; by_rule: Record<string, number>
}

export function listBatches(db: DatabaseSync): BatchRow[] {
  return (db.prepare("SELECT * FROM batches ORDER BY uploaded_at DESC").all() as (Omit<BatchRow, "by_rule"> & { by_rule: string })[])
    .map((b) => ({ ...b, by_rule: JSON.parse(b.by_rule || "{}") as Record<string, number> }))
}

export function listReconRuns(db: DatabaseSync) {
  return db.prepare("SELECT * FROM recon_runs ORDER BY uploaded_at DESC").all() as {
    id: string; filename: string; uploaded_at: string; uploaded_by: string; lines: number; matched: number; short_paid: number
    excess_paid: number; not_remitted: number; unknown: number; expected_total: number; remitted_total: number
  }[]
}

export function reconLines(db: DatabaseSync, runId: string) {
  return db.prepare(`SELECT l.*, (SELECT id FROM tickets t WHERE t.ref_id = l.run_id AND (t.order_id = l.order_id OR (t.order_id IS NULL AND t.title LIKE '%' || l.awb || '%')) LIMIT 1) ticket_id
      FROM recon_lines l WHERE run_id = ? ORDER BY CASE status WHEN 'Matched' THEN 1 ELSE 0 END, status, order_id`).all(runId) as
    { id: number; run_id: string; awb: string | null; order_id: string | null; courier: string; expected: number; remitted: number; status: string; ticket_id: string | null }[]
}

export function auditLog(db: DatabaseSync, opts: { entity_id?: string; actor?: string; limit?: number }) {
  const where: string[] = [], p: (string | number)[] = []
  if (opts.entity_id) { where.push("entity_id = ?"); p.push(opts.entity_id) }
  if (opts.actor) { where.push("actor = ?"); p.push(opts.actor) }
  const w = where.length ? `WHERE ${where.join(" AND ")}` : ""
  return db.prepare(`SELECT * FROM audit_log ${w} ORDER BY at DESC, id DESC LIMIT ?`).all(...p, opts.limit ?? 200) as
    { id: number; at: string; actor: string; action: string; entity: string; entity_id: string; detail: string }[]
}

/** Query-string -> plain object for zod. */
export const params = (url: string) => Object.fromEntries(new URL(url).searchParams)
