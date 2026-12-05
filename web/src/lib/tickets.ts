// The work queue: creating tickets, moving them through their life cycle, and the SLA watch.
// Functions take the db handle and never open their own transaction, so callers (API routes,
// the seed) decide the transaction boundary.

import type { DatabaseSync } from "node:sqlite"
import { audit, nextId } from "./db"
import { AGENTS, CHECKER, RULES } from "./reference"
import { DAY, HOUR, iso } from "./util"

export const TICKET_TYPES = ["VALIDATION", "SLA", "DOCUMENT", "RECON"] as const
export type TicketType = (typeof TICKET_TYPES)[number]
export const TICKET_STATUSES = ["Open", "In progress", "Pending approval", "Escalated", "Resolved"] as const
export type TicketStatus = (typeof TICKET_STATUSES)[number]

export const RESOLUTION_CODES: Record<TicketType, string[]> = {
  VALIDATION: ["Corrected and re-uploaded", "Confirmed with seller", "Duplicate removed", "Order cancelled"],
  SLA: ["Courier escalated", "Customer informed", "Re-shipped", "Delivered"],
  DOCUMENT: ["Corrected invoice received", "Verified with seller", "Order cancelled"],
  RECON: ["Courier paid difference", "Debit note raised", "Data error corrected"],
}

export type Ticket = {
  id: string; type: TicketType; rule_code: string; order_id: string | null; ref_id: string | null
  row_no: number | null; title: string; detail: string; raw_json: string | null; priority: string
  status: TicketStatus; owner: string | null; amount: number; needs_approval: number
  created_at: string; due_at: string; started_at: string | null; resolved_at: string | null
  resolution_code: string | null; resolution_note: string | null; submitted_by: string | null; approved_by: string | null
}

export type NewTicket = {
  type: TicketType; rule_code: string; title: string; detail: string; priority: "P1" | "P2" | "P3"
  created_at: string; actor: string
  order_id?: string | null; ref_id?: string | null; row_no?: number | null; raw_json?: string | null; amount?: number
}

export function createTicket(db: DatabaseSync, t: NewTicket): string {
  const id = nextId(db, "TKT", 1001)
  const amount = t.amount ?? 0
  const due = iso(Date.parse(t.created_at) + RULES.tatHours[t.priority] * HOUR)
  db.prepare(`INSERT INTO tickets (id, type, rule_code, order_id, ref_id, row_no, title, detail, raw_json, priority,
      status, owner, amount, needs_approval, created_at, due_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', NULL, ?, ?, ?, ?)`)
    .run(id, t.type, t.rule_code, t.order_id ?? null, t.ref_id ?? null, t.row_no ?? null, t.title, t.detail,
      t.raw_json ?? null, t.priority, amount, amount >= RULES.approvalAbove ? 1 : 0, t.created_at, due)
  audit(db, t.created_at, t.actor, "ticket.created", "ticket", id, `${t.type} ${t.rule_code}: ${t.title}`)
  return id
}

// ------------------------------------------------------------------ life cycle
export type Role = "agent" | "checker"
export type Action =
  | { action: "assign"; owner: string }
  | { action: "start" }
  | { action: "resolve"; resolution_code: string; note: string }
  | { action: "escalate"; note: string }
  | { action: "approve"; note?: string }
  | { action: "reject"; note: string }

export class TicketError extends Error {
  constructor(public status: number, message: string) { super(message) }
}

/**
 * Apply one action to a ticket. Business rules (each one is a test case in qa/):
 *  - start: Open or Escalated -> In progress; the actor becomes the owner if there is none.
 *  - resolve: only from In progress, only by the owner; needs a valid reason code and a note of
 *    at least 10 characters. Tickets worth >= Rs 10,000 go to Pending approval (maker-checker).
 *  - escalate: Open or In progress -> Escalated, note required; becomes P1, due within 4 h.
 *  - assign: only to one of the agents or the checker.
 *  - approve / reject: only a checker, only Pending approval, never the person who submitted it.
 */
export function applyAction(db: DatabaseSync, id: string, act: Action, actor: string, role: Role, now: Date): Ticket {
  const t = db.prepare("SELECT * FROM tickets WHERE id = ?").get(id) as Ticket | undefined
  if (!t) throw new TicketError(404, `Ticket ${id} not found`)
  const at = iso(now)
  const set = (fields: Partial<Ticket>) => {
    const keys = Object.keys(fields)
    db.prepare(`UPDATE tickets SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = ?`)
      .run(...keys.map((k) => (fields as Record<string, string | number | null>)[k]), id)
  }
  const closed = t.status === "Resolved"

  switch (act.action) {
    case "assign": {
      if (closed) throw new TicketError(409, "Ticket is already resolved")
      if (!act.owner?.trim()) throw new TicketError(400, "owner is required")
      const people: string[] = [...AGENTS, CHECKER]
      if (!people.includes(act.owner.trim())) throw new TicketError(400, `owner must be one of: ${people.join(", ")}`)
      set({ owner: act.owner.trim() })
      audit(db, at, actor, "ticket.assigned", "ticket", id, `to ${act.owner.trim()}`)
      break
    }
    case "start": {
      if (t.status !== "Open" && t.status !== "Escalated") throw new TicketError(409, `Cannot start a ticket that is ${t.status}`)
      set({ status: "In progress", owner: t.owner ?? actor, started_at: t.started_at ?? at })
      audit(db, at, actor, "ticket.started", "ticket", id)
      break
    }
    case "resolve": {
      if (t.status !== "In progress") throw new TicketError(409, `Only an In progress ticket can be resolved (this one is ${t.status})`)
      if (t.owner && t.owner !== actor && role !== "checker") throw new TicketError(403, `Only the owner (${t.owner}) can resolve this ticket`)
      if (!RESOLUTION_CODES[t.type].includes(act.resolution_code)) {
        throw new TicketError(400, `resolution_code must be one of: ${RESOLUTION_CODES[t.type].join(", ")}`)
      }
      if ((act.note ?? "").trim().length < 10) throw new TicketError(400, "note must be at least 10 characters")
      const needsApproval = t.needs_approval === 1
      set({
        status: needsApproval ? "Pending approval" : "Resolved",
        resolution_code: act.resolution_code, resolution_note: act.note.trim(), submitted_by: actor,
        resolved_at: needsApproval ? null : at,
      })
      audit(db, at, actor, needsApproval ? "ticket.submitted_for_approval" : "ticket.resolved", "ticket", id,
        `${act.resolution_code}: ${act.note.trim()}`)
      break
    }
    case "escalate": {
      if (t.status !== "Open" && t.status !== "In progress") throw new TicketError(409, `Cannot escalate a ticket that is ${t.status}`)
      if ((act.note ?? "").trim().length < 10) throw new TicketError(400, "note must be at least 10 characters")
      // P1 means a 4-hour TAT; escalating never gives a ticket more time than it already had.
      const due = iso(Math.min(Date.parse(t.due_at), now.getTime() + RULES.tatHours.P1 * HOUR))
      set({ status: "Escalated", priority: "P1", due_at: due, resolution_note: act.note.trim() })
      audit(db, at, actor, "ticket.escalated", "ticket", id, act.note.trim())
      break
    }
    case "approve":
    case "reject": {
      if (role !== "checker") throw new TicketError(403, "Only a checker can approve or reject")
      if (t.status !== "Pending approval") throw new TicketError(409, `Ticket is ${t.status}, not Pending approval`)
      if (t.submitted_by === actor) throw new TicketError(403, "You cannot approve your own resolution")
      if (act.action === "approve") {
        set({ status: "Resolved", approved_by: actor, resolved_at: at })
        audit(db, at, actor, "ticket.approved", "ticket", id, act.note ?? "")
      } else {
        if ((act.note ?? "").trim().length < 10) throw new TicketError(400, "note must be at least 10 characters")
        set({ status: "In progress", resolution_note: `Rejected by ${actor}: ${act.note.trim()}` })
        audit(db, at, actor, "ticket.rejected", "ticket", id, act.note.trim())
      }
      break
    }
    default:
      throw new TicketError(400, "Unknown action")
  }
  return db.prepare("SELECT * FROM tickets WHERE id = ?").get(id) as Ticket
}

// ------------------------------------------------------------------ SLA watch
const OPEN_ORDER = ["Placed", "Packed", "In transit", "Out for delivery"]

export const fmtIST = (isoText: string) =>
  new Date(isoText).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false })

export const fmtDuration = (ms: number) => {
  const h = Math.floor(Math.abs(ms) / HOUR)
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : `${h}h ${Math.floor((Math.abs(ms) % HOUR) / 60000)}m`
}

/**
 * Check every undelivered order against its promised date.
 *  - due within 24h -> SLA_RISK ticket (P2)
 *  - past due       -> SLA_BREACH ticket (P1); an open RISK ticket is upgraded instead of duplicated
 *  - order delivered / cancelled -> its open SLA tickets are closed by the system
 * Idempotent: running it twice creates nothing new.
 */
export function runSlaWatch(db: DatabaseSync, now: Date, actor = "System") {
  const nowMs = now.getTime()
  let created = 0, upgraded = 0, autoClosed = 0
  type O = { order_id: string; status: string; promised_at: string; courier: string; city: string; amount: number }
  const orders = db.prepare(
    `SELECT order_id, status, promised_at, courier, city, amount FROM orders WHERE status IN (${OPEN_ORDER.map(() => "?").join(",")})`,
  ).all(...OPEN_ORDER) as O[]

  for (const o of orders) {
    const promised = Date.parse(o.promised_at)
    const want = nowMs > promised ? "SLA_BREACH" : promised - nowMs <= DAY ? "SLA_RISK" : null
    if (!want) continue
    const existing = db.prepare("SELECT id, rule_code, status FROM tickets WHERE type = 'SLA' AND order_id = ? ORDER BY created_at")
      .all(o.order_id) as { id: string; rule_code: string; status: string }[]
    const open = existing.find((t) => t.status !== "Resolved")
    if (existing.some((t) => t.rule_code === want)) continue
    const crossed = want === "SLA_BREACH" ? promised : promised - DAY
    const at = iso(Math.min(nowMs, crossed))
    if (want === "SLA_BREACH" && open && open.rule_code === "SLA_RISK") {
      db.prepare(`UPDATE tickets SET rule_code = 'SLA_BREACH', priority = 'P1', title = ?, detail = ?, due_at = ? WHERE id = ?`)
        .run(`SLA breached: ${o.order_id} (${o.courier}, ${o.city})`,
          `Promised by ${fmtIST(o.promised_at)}, still ${o.status}. Upgraded from at-risk when the promise date passed.`,
          iso(Math.min(nowMs, crossed) + RULES.tatHours.P1 * HOUR), open.id)
      audit(db, at, actor, "ticket.upgraded", "ticket", open.id, "SLA_RISK -> SLA_BREACH")
      upgraded++
      continue
    }
    if (open) continue
    createTicket(db, {
      type: "SLA", rule_code: want, order_id: o.order_id, amount: o.amount, actor, created_at: at,
      priority: want === "SLA_BREACH" ? "P1" : "P2",
      title: `${want === "SLA_BREACH" ? "SLA breached" : "SLA at risk"}: ${o.order_id} (${o.courier}, ${o.city})`,
      detail: want === "SLA_BREACH"
        ? `Promised by ${fmtIST(o.promised_at)}, still ${o.status}.`
        : `Promised by ${fmtIST(o.promised_at)} (in ${fmtDuration(promised - nowMs)}), still ${o.status}.`,
    })
    created++
  }

  // Close SLA tickets whose order has reached a final state.
  const stale = db.prepare(`SELECT t.id, o.status, o.delivered_at FROM tickets t JOIN orders o ON o.order_id = t.order_id
      WHERE t.type = 'SLA' AND t.status != 'Resolved' AND o.status IN ('Delivered', 'Returned', 'Cancelled')`).all() as
    { id: string; status: string; delivered_at: string | null }[]
  for (const s of stale) {
    const at = s.delivered_at && Date.parse(s.delivered_at) <= nowMs ? s.delivered_at : iso(now)
    db.prepare(`UPDATE tickets SET status = 'Resolved', resolved_at = ?, resolution_code = 'Delivered',
        resolution_note = ?, submitted_by = ?, approved_by = CASE WHEN needs_approval = 1 THEN ? ELSE NULL END WHERE id = ?`)
      .run(at, `Order ${s.status.toLowerCase()}; closed automatically by the SLA watch.`, actor, actor, s.id)
    audit(db, at, actor, "ticket.auto_closed", "ticket", s.id, `order ${s.status}`)
    autoClosed++
  }
  return { created, upgraded, autoClosed }
}

export { CHECKER }
