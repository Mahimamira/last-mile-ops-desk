// Numbers for the Overview, Insights and Reports pages. Every figure is one SQL query that can be
// run by hand (the same queries are in /sql with their results).
import type { DatabaseSync } from "node:sqlite"
import { AGENTS, COURIERS } from "./reference"
import { DAY, HOUR, iso, round2, ymd } from "./util"

const IST = 5.5 * HOUR
const istMidnight = (ms: number) => Math.floor((ms + IST) / DAY) * DAY - IST
const OPEN_ORDER = "('Placed','Packed','In transit','Out for delivery')"
type Num = { n: number | null }

const pct = (a: number, b: number) => (b ? round2((100 * a) / b) : null)

export function overview(db: DatabaseSync, now: Date) {
  const n = now.getTime()
  const today = istMidnight(n)
  const num = (sql: string, ...p: (string | number)[]) => Number((db.prepare(sql).get(...p) as Num).n ?? 0)

  const onTime = (from: number, to: number) => {
    const row = db.prepare(`SELECT COUNT(*) total, SUM(delivered_at <= promised_at) ok FROM orders
        WHERE delivered_at IS NOT NULL AND delivered_at >= ? AND delivered_at < ?`).get(iso(from), iso(to)) as { total: number; ok: number | null }
    return { total: row.total, ok: row.ok ?? 0, pct: pct(row.ok ?? 0, row.total) }
  }
  // Tickets the system closed by itself (order delivered) are left out of the team's TAT.
  const tatRow = (from: number, to: number) => db.prepare(`SELECT COUNT(*) total,
      AVG((julianday(resolved_at) - julianday(created_at)) * 24) hours, SUM(resolved_at <= due_at) within
      FROM tickets WHERE resolved_at >= ? AND resolved_at < ? AND COALESCE(submitted_by, '') != 'System'`)
    .get(iso(from), iso(to)) as { total: number; hours: number | null; within: number | null }

  const cod = db.prepare(`SELECT COUNT(*) orders, COALESCE(SUM(amount), 0) amount,
      SUM(delivered_at < ?) overdue, COALESCE(SUM(CASE WHEN delivered_at < ? THEN amount END), 0) overdue_amount
      FROM orders o WHERE payment_mode = 'COD' AND status = 'Delivered'
      AND NOT EXISTS (SELECT 1 FROM recon_lines l WHERE l.order_id = o.order_id AND l.status IN ('Matched','Short paid','Excess paid'))`)
    .get(iso(n - 2 * DAY), iso(n - 2 * DAY)) as { orders: number; amount: number; overdue: number | null; overdue_amount: number }

  const on7 = onTime(n - 7 * DAY, n)
  const t7 = tatRow(n - 7 * DAY, n)

  const kpis = {
    orders_today: num("SELECT COUNT(*) n FROM orders WHERE order_date >= ?", iso(today)),
    orders_same_time_yesterday: num("SELECT COUNT(*) n FROM orders WHERE order_date >= ? AND order_date < ?", iso(today - DAY), iso(n - DAY)),
    open_orders: num(`SELECT COUNT(*) n FROM orders WHERE status IN ${OPEN_ORDER}`),
    held_for_invoice: num("SELECT COUNT(*) n FROM documents WHERE status = 'Pending'"),
    on_time_7d: on7.pct, delivered_7d: on7.total, delivered_on_time_7d: on7.ok,
    sla_at_risk: num("SELECT COUNT(*) n FROM tickets WHERE rule_code = 'SLA_RISK' AND status != 'Resolved'"),
    sla_breached: num("SELECT COUNT(*) n FROM tickets WHERE rule_code = 'SLA_BREACH' AND status != 'Resolved'"),
    open_tickets: num("SELECT COUNT(*) n FROM tickets WHERE status != 'Resolved'"),
    overdue_tickets: num("SELECT COUNT(*) n FROM tickets WHERE status != 'Resolved' AND due_at < ?", iso(n)),
    pending_approval: num("SELECT COUNT(*) n FROM tickets WHERE status = 'Pending approval'"),
    avg_tat_hours_7d: t7.hours === null ? null : round2(t7.hours),
    within_tat_pct_7d: pct(t7.within ?? 0, t7.total),
    resolved_7d: t7.total,
    cod_awaiting_orders: cod.orders, cod_awaiting_amount: round2(cod.amount),
    cod_overdue_orders: cod.overdue ?? 0, cod_overdue_amount: round2(cod.overdue_amount),
  }

  // 14-day series, one point per IST calendar day.
  const daily = Array.from({ length: 14 }, (_, i) => {
    const start = today - (13 - i) * DAY, end = start + DAY
    const a = iso(start), b = iso(Math.min(end, n))
    return {
      date: ymd(start + IST),
      placed: num("SELECT COUNT(*) n FROM orders WHERE order_date >= ? AND order_date < ?", a, b),
      delivered: num("SELECT COUNT(*) n FROM orders WHERE delivered_at >= ? AND delivered_at < ?", a, b),
      late: num("SELECT COUNT(*) n FROM orders WHERE delivered_at >= ? AND delivered_at < ? AND delivered_at > promised_at", a, b),
      tickets_opened: num("SELECT COUNT(*) n FROM tickets WHERE created_at >= ? AND created_at < ?", a, b),
      tickets_resolved: num("SELECT COUNT(*) n FROM tickets WHERE resolved_at >= ? AND resolved_at < ?", a, b),
    }
  })

  const by_type = db.prepare(`SELECT type, COUNT(*) open, SUM(due_at < ?) overdue, SUM(priority = 'P1') p1
      FROM tickets WHERE status != 'Resolved' GROUP BY type ORDER BY open DESC`).all(iso(n)) as
    { type: string; open: number; overdue: number; p1: number }[]

  return { as_of: iso(n), kpis, daily, by_type, couriers: courierScorecard(db, now), agents: agentBoard(db, now), attention: attention(db, now) }
}

export function courierScorecard(db: DatabaseSync, now: Date) {
  const since = iso(now.getTime() - 14 * DAY)
  return Object.keys(COURIERS).map((courier) => {
    const r = db.prepare(`SELECT COUNT(*) shipments,
        SUM(delivered_at IS NOT NULL) delivered, SUM(delivered_at <= promised_at) on_time,
        AVG(CASE WHEN delivered_at IS NOT NULL THEN julianday(delivered_at) - julianday(shipped_at) END) transit_days,
        SUM(status IN ('In transit','Out for delivery')) in_transit, SUM(status = 'Returned') returned
        FROM orders WHERE courier = ? AND shipped_at IS NOT NULL AND order_date >= ?`).get(courier, since) as
      { shipments: number; delivered: number | null; on_time: number | null; transit_days: number | null; in_transit: number | null; returned: number | null }
    const breaches = (db.prepare(`SELECT COUNT(*) n FROM tickets t JOIN orders o ON o.order_id = t.order_id
        WHERE o.courier = ? AND t.rule_code = 'SLA_BREACH' AND t.status != 'Resolved'`).get(courier) as Num).n ?? 0
    const cod = db.prepare(`SELECT COALESCE(SUM(expected - remitted), 0) gap FROM recon_lines
        WHERE courier = ? AND status IN ('Short paid','Not remitted')`).get(courier) as { gap: number }
    return {
      courier, shipments: r.shipments, delivered: r.delivered ?? 0, in_transit: r.in_transit ?? 0, returned: r.returned ?? 0,
      on_time_pct: pct(r.on_time ?? 0, r.delivered ?? 0),
      avg_transit_days: r.transit_days === null ? null : round2(r.transit_days),
      open_breaches: breaches, cod_gap: round2(cod.gap),
    }
  }).sort((a, b) => (b.on_time_pct ?? 0) - (a.on_time_pct ?? 0))
}

export function agentBoard(db: DatabaseSync, now: Date) {
  const since = iso(now.getTime() - 7 * DAY)
  return AGENTS.map((agent) => {
    const open = db.prepare("SELECT COUNT(*) n, SUM(due_at < ?) overdue FROM tickets WHERE owner = ? AND status != 'Resolved'")
      .get(iso(now), agent) as { n: number; overdue: number | null }
    const done = db.prepare(`SELECT COUNT(*) n, AVG((julianday(resolved_at) - julianday(created_at)) * 24) hours, SUM(resolved_at <= due_at) within
        FROM tickets WHERE submitted_by = ? AND resolved_at >= ?`).get(agent, since) as { n: number; hours: number | null; within: number | null }
    return {
      agent, open: open.n, overdue: open.overdue ?? 0, resolved_7d: done.n,
      avg_tat_hours: done.hours === null ? null : round2(done.hours), within_tat_pct: pct(done.within ?? 0, done.n),
    }
  })
}

export function attention(db: DatabaseSync, now: Date, limit = 8) {
  return db.prepare(`SELECT id, type, rule_code, title, priority, status, owner, due_at, amount FROM tickets
      WHERE status != 'Resolved' ORDER BY (due_at < ?) DESC, priority, due_at LIMIT ?`).all(iso(now), limit) as
    { id: string; type: string; rule_code: string; title: string; priority: string; status: string; owner: string | null; due_at: string; amount: number }[]
}

// ------------------------------------------------------------------ 2025 history (Insights)
export function insights(db: DatabaseSync) {
  const all = <T>(sql: string) => db.prepare(sql).all() as T[]
  const total = (db.prepare("SELECT COUNT(*) n FROM history_orders").get() as Num).n ?? 0
  if (!total) return null

  const DELIVERED = "order_status IN ('Delivered','Returned') AND sla_breached IS NOT NULL"
  const monthly = all<{ month: string; orders: number; revenue: number; breach_pct: number; return_pct: number }>(`
    SELECT order_month month, COUNT(*) orders, ROUND(SUM(net_revenue)) revenue,
      ROUND(100.0 * SUM(CASE WHEN ${DELIVERED} THEN sla_breached END) / SUM(CASE WHEN ${DELIVERED} THEN 1 END), 1) breach_pct,
      ROUND(100.0 * SUM(is_returned) / COUNT(*), 1) return_pct
    FROM history_orders GROUP BY order_month ORDER BY order_month`)
  const couriers = all<{ courier: string; orders: number; breach_pct: number; avg_days: number }>(`
    SELECT courier, COUNT(*) orders, ROUND(100.0 * AVG(sla_breached), 1) breach_pct, ROUND(AVG(days_to_deliver), 2) avg_days
    FROM history_orders WHERE ${DELIVERED} GROUP BY courier ORDER BY breach_pct DESC`)
  const regions = all<{ region: string; orders: number; breach_pct: number; avg_days: number }>(`
    SELECT region, COUNT(*) orders, ROUND(100.0 * AVG(sla_breached), 1) breach_pct, ROUND(AVG(days_to_deliver), 2) avg_days
    FROM history_orders WHERE ${DELIVERED} GROUP BY region ORDER BY breach_pct DESC`)
  const reasons = all<{ reason: string; orders: number }>(`
    SELECT return_reason reason, COUNT(*) orders FROM history_orders WHERE is_returned = 1 AND return_reason IS NOT NULL
    GROUP BY return_reason ORDER BY orders DESC`)
  const payment = all<{ payment: string; orders: number; return_pct: number }>(`
    SELECT CASE WHEN payment_mode = 'COD' THEN 'COD' ELSE 'Prepaid' END payment, COUNT(*) orders,
      ROUND(100.0 * SUM(is_returned) / COUNT(*), 1) return_pct FROM history_orders GROUP BY 1`)
  const festive = all<{ festive: number; breach_pct: number; orders: number }>(`
    SELECT festive_season festive, COUNT(*) orders, ROUND(100.0 * AVG(sla_breached), 1) breach_pct
    FROM history_orders WHERE ${DELIVERED} GROUP BY festive_season`)

  const worst = couriers[0], best = couriers[couriers.length - 1]
  const cod = payment.find((p) => p.payment === "COD"), pre = payment.find((p) => p.payment === "Prepaid")
  const fest = festive.find((f) => f.festive === 1), norm = festive.find((f) => f.festive === 0)
  const findings = [
    worst && best && `${worst.courier} missed the delivery promise on ${worst.breach_pct}% of orders; ${best.courier} on ${best.breach_pct}%.`,
    regions[0] && `${regions[0].region} has the highest breach rate (${regions[0].breach_pct}%), with ${regions[0].avg_days} days average delivery time.`,
    fest && norm && `In festive weeks the breach rate was ${fest.breach_pct}%, against ${norm.breach_pct}% in normal weeks.`,
    cod && pre && `COD orders were returned ${cod.return_pct}% of the time; prepaid orders ${pre.return_pct}%.`,
    reasons[0] && `Most common return reason: "${reasons[0].reason}" (${reasons[0].orders} orders).`,
  ].filter(Boolean) as string[]

  return { total, monthly, couriers, regions, reasons, payment, festive, findings }
}

// ------------------------------------------------------------------ reports
export function openTicketsReport(db: DatabaseSync, now: Date) {
  return (db.prepare(`SELECT id, type, rule_code, priority, status, COALESCE(owner, '') owner, order_id, title,
      created_at, due_at, amount FROM tickets WHERE status != 'Resolved' ORDER BY due_at`).all() as Record<string, string | number>[])
    .map((t) => {
      const due = Date.parse(String(t.due_at))
      return { ...t, age_hours: round2((now.getTime() - Date.parse(String(t.created_at))) / HOUR), tat_state: due < now.getTime() ? "OVERDUE" : due - now.getTime() < 2 * HOUR ? "DUE SOON" : "ON TRACK" }
    })
}
