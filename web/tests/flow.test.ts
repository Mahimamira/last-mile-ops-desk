// End-to-end checks of the data layer against a throw-away SQLite file:
// seed -> SLA watch -> ticket life cycle (maker-checker) -> batch upload -> COD reconciliation -> invoice OCR.
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { beforeAll, describe, expect, it } from "vitest"

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "opsdesk-test-"))
process.env.OPS_DB_PATH = path.join(dir, "test.db")
const NOW = new Date("2026-12-05T06:00:00Z") // 11:30 IST

type Db = typeof import("../src/lib/db")
type Tk = typeof import("../src/lib/tickets")
let db: ReturnType<Db["getDb"]>
let L: { db: Db; tk: Tk; batches: typeof import("../src/lib/batches"); recon: typeof import("../src/lib/recon"); seed: typeof import("../src/lib/seed"); docs: typeof import("../src/lib/documents") }
const count = (sql: string, ...p: (string | number)[]) => (db.prepare(sql).get(...p) as { n: number }).n

beforeAll(async () => {
  L = {
    db: await import("../src/lib/db"), tk: await import("../src/lib/tickets"), batches: await import("../src/lib/batches"),
    recon: await import("../src/lib/recon"), seed: await import("../src/lib/seed"), docs: await import("../src/lib/documents"),
  }
  L.db.resetDb(NOW)
  db = L.db.getDb()
})

describe("seed", () => {
  it("loads history and live data", () => {
    expect(count("SELECT COUNT(*) n FROM history_orders")).toBeGreaterThan(5000)
    expect(count("SELECT COUNT(*) n FROM orders")).toBeGreaterThan(500)
    expect(count("SELECT COUNT(*) n FROM batches")).toBe(1)
    expect(count("SELECT COUNT(*) n FROM documents WHERE status = 'Pending'")).toBeGreaterThan(0)
    expect(count("SELECT COUNT(*) n FROM tickets WHERE status != 'Resolved'")).toBeGreaterThan(0)
  })
  it("never creates a COD order above the COD limit (QA-BUG-05)", () => {
    expect(count("SELECT COUNT(*) n FROM orders WHERE payment_mode = 'COD' AND amount > 50000")).toBe(0)
  })
  it("never has an open SLA ticket on a delivered order", () => {
    expect(count(`SELECT COUNT(*) n FROM tickets t JOIN orders o ON o.order_id = t.order_id
      WHERE t.type = 'SLA' AND t.status != 'Resolved' AND o.status IN ('Delivered','Returned','Cancelled')`)).toBe(0)
  })
  it("has no future timestamps", () => {
    const iso = NOW.toISOString()
    expect(count("SELECT COUNT(*) n FROM orders WHERE order_date > ? OR delivered_at > ?", iso, iso)).toBe(0)
    expect(count("SELECT COUNT(*) n FROM tickets WHERE created_at > ? OR resolved_at > ?", iso, iso)).toBe(0)
    expect(count("SELECT COUNT(*) n FROM audit_log WHERE at > ?", iso)).toBe(0)
  })
})

describe("SLA watch", () => {
  it("is idempotent", () => {
    const again = L.tk.runSlaWatch(db, NOW)
    expect(again).toEqual({ created: 0, upgraded: 0, autoClosed: 0 })
  })
  it("raises a breach once the promise date passes", () => {
    const o = db.prepare("SELECT order_id FROM orders o WHERE status = 'In transit' AND NOT EXISTS (SELECT 1 FROM tickets t WHERE t.order_id = o.order_id) ORDER BY promised_at DESC LIMIT 1").get() as { order_id: string }
    db.prepare("UPDATE orders SET promised_at = ? WHERE order_id = ?").run(new Date(NOW.getTime() - 3600_000).toISOString(), o.order_id)
    const res = L.tk.runSlaWatch(db, NOW)
    expect(res.created + res.upgraded).toBe(1)
    expect(count("SELECT COUNT(*) n FROM tickets WHERE order_id = ? AND rule_code = 'SLA_BREACH' AND priority = 'P1'", o.order_id)).toBe(1)
  })
})

describe("ticket life cycle (maker-checker)", () => {
  const AT = NOW.toISOString()
  let id = ""
  beforeAll(() => {
    id = L.tk.createTicket(db, { type: "RECON", rule_code: "RECON_SHORT", title: "test", detail: "test", priority: "P2", created_at: AT, actor: "System", amount: 12000 })
  })
  const act = (a: Parameters<Tk["applyAction"]>[2], actor: string, role: "agent" | "checker" = "agent") => L.tk.applyAction(db, id, a, actor, role, NOW)
  const err = (fn: () => unknown) => { try { fn(); return null } catch (e) { return (e as { status: number }).status } }

  it("cannot resolve before starting", () => expect(err(() => act({ action: "resolve", resolution_code: "Courier paid balance", note: "UTR received today" }, "Mahima R"))).toBe(409))
  it("start sets the owner", () => expect(act({ action: "start" }, "Mahima R").owner).toBe("Mahima R"))
  it("only the owner can resolve", () => expect(err(() => act({ action: "resolve", resolution_code: "Courier paid balance", note: "UTR received today" }, "Priya K"))).toBe(403))
  it("needs a valid reason code", () => expect(err(() => act({ action: "resolve", resolution_code: "Because", note: "UTR received today" }, "Mahima R"))).toBe(400))
  it("needs a real note", () => expect(err(() => act({ action: "resolve", resolution_code: "Courier paid balance", note: "ok" }, "Mahima R"))).toBe(400))
  it("goes to Pending approval at Rs 10,000+", () => {
    const code = L.tk.RESOLUTION_CODES.RECON[0]
    expect(act({ action: "resolve", resolution_code: code, note: "Courier confirmed the balance by mail" }, "Mahima R").status).toBe("Pending approval")
  })
  it("an agent cannot approve", () => expect(err(() => act({ action: "approve" }, "Priya K"))).toBe(403))
  it("the maker cannot approve their own work, even as checker", () => expect(err(() => act({ action: "approve" }, "Mahima R", "checker"))).toBe(403))
  it("the checker approves", () => {
    const t = act({ action: "approve" }, "Divya N (Team Lead)", "checker")
    expect(t.status).toBe("Resolved")
    expect(t.approved_by).toBe("Divya N (Team Lead)")
  })
  it("a resolved ticket cannot be reopened by start", () => expect(err(() => act({ action: "start" }, "Mahima R"))).toBe(409))
  it("every step is in the audit log", () => {
    const actions = (db.prepare("SELECT action FROM audit_log WHERE entity_id = ? ORDER BY id").all(id) as { action: string }[]).map((r) => r.action)
    expect(actions).toEqual(["ticket.created", "ticket.started", "ticket.submitted_for_approval", "ticket.approved"])
  })
})

describe("batch upload", () => {
  it("dry run writes nothing", () => {
    const before = count("SELECT COUNT(*) n FROM orders")
    const csv = L.seed.sampleBatchCsv(db, NOW)
    const res = L.batches.ingestBatch(db, csv, { filename: "t.csv", actor: "Mahima R", now: NOW, commit: false })
    expect(res.batch_id).toBeNull()
    expect(res.report.total).toBe(52)
    expect(res.report.invalid).toBe(12)
    expect(count("SELECT COUNT(*) n FROM orders")).toBe(before)
  })
  it("commit accepts the good rows and raises one ticket per bad row", () => {
    const csv = L.seed.sampleBatchCsv(db, NOW)
    const res = L.batches.ingestBatch(db, csv, { filename: "t.csv", actor: "Mahima R", now: NOW, commit: true })
    expect(res.report.valid).toBe(40)
    expect(res.ticket_ids).toHaveLength(12)
    expect(new Set(res.report.rows.flatMap((r) => r.errors.map((e) => e.code))).size).toBe(12) // every rule fired
    expect(count("SELECT COUNT(*) n FROM orders WHERE source = ?", res.batch_id!)).toBe(40)
  })
  it("uploading the same file again is caught as duplicates", () => {
    const csv = L.seed.sampleBatchCsv(db, NOW)
    const res = L.batches.ingestBatch(db, csv, { filename: "t.csv", actor: "Mahima R", now: NOW, commit: false })
    expect(res.report.valid).toBe(0)
    expect(res.report.byRule.R02).toBeGreaterThanOrEqual(40)
  })
  it("rejects a file with missing columns", () => {
    expect(() => L.batches.ingestBatch(db, "order_id,city\nX,Y", { filename: "x.csv", actor: "Mahima R", now: NOW, commit: false })).toThrow(/Missing column/)
  })
})

describe("COD reconciliation", () => {
  it("finds every kind of gap in the sample file", () => {
    const csv = L.recon.sampleRemittanceCsv(db, NOW)
    const res = L.recon.reconcile(db, csv, { filename: "r.csv", actor: "Mahima R", now: NOW })
    expect(res.summary.matched).toBeGreaterThan(0)
    expect(res.summary.short_paid).toBeGreaterThan(0)
    expect(res.summary.not_remitted).toBeGreaterThan(0)
    expect(res.summary.unknown).toBe(1)
    // One ticket per problem line, except orders that already have an open "not remitted" ticket from an earlier file.
    expect(res.ticket_ids.length).toBeGreaterThan(0)
    expect(res.ticket_ids.length).toBeLessThanOrEqual(res.summary.short_paid + res.summary.excess_paid + res.summary.not_remitted + res.summary.unknown)
    const dupes = db.prepare("SELECT order_id, COUNT(*) n FROM tickets WHERE rule_code = 'RECON_MISSING' AND status != 'Resolved' GROUP BY order_id HAVING n > 1").all()
    expect(dupes).toEqual([])
  })
  it("a second upload of the same file is marked Duplicate, not paid twice", () => {
    const run1 = db.prepare("SELECT id FROM recon_runs ORDER BY id DESC LIMIT 1").get() as { id: string }
    const lines = db.prepare("SELECT awb, courier, remitted FROM recon_lines WHERE run_id = ? AND status = 'Matched'").all(run1.id) as { awb: string; courier: string; remitted: number }[]
    const csv = "remittance_date,courier,awb,cod_amount,utr\n" + lines.map((l) => `2026-12-05,${l.courier},${l.awb},${l.remitted},UTR1`).join("\n")
    const res = L.recon.reconcile(db, csv, { filename: "again.csv", actor: "Mahima R", now: NOW })
    expect(res.summary.duplicate).toBe(lines.length)
    expect(res.summary.matched).toBe(0)
  })
})

describe("metrics", () => {
  it("overview numbers are consistent", async () => {
    const { overview } = await import("../src/lib/metrics")
    const o = overview(db, NOW)
    expect(o.daily).toHaveLength(14)
    expect(o.kpis.open_tickets).toBe(count("SELECT COUNT(*) n FROM tickets WHERE status != 'Resolved'"))
    expect(o.kpis.on_time_7d).toBeGreaterThan(50)
    expect(o.kpis.on_time_7d).toBeLessThan(100)
    expect(o.by_type.reduce((s, t) => s + t.open, 0)).toBe(o.kpis.open_tickets)
    expect(o.couriers).toHaveLength(5)
  })
  it("insights reads the 2025 history", async () => {
    const { insights } = await import("../src/lib/metrics")
    const i = insights(db)!
    expect(i.monthly.length).toBe(12)
    expect(i.findings.length).toBeGreaterThanOrEqual(4)
  })
})

describe("invoice check", () => {
  it("parses invoice text with OCR noise", () => {
    const f = L.docs.parseInvoiceText("KRP / 2526 / 0042\nOrder Ref: ORD-5OO123\nBill To: Priya Iyer\nTotal payable Rs. 12,499.00")
    expect(f).toEqual({ invoice_no: "KRP/2526/0042", order_ref: "ORD-500123", name: "Priya Iyer", amount: 12499 })
  })
  it("reads a rendered invoice with OCR and verifies a matching one", async () => {
    const doc = db.prepare(`SELECT d.id FROM documents d JOIN orders o ON o.order_id = d.order_id
        WHERE d.status = 'Pending' AND d.billed_order_ref = o.order_id AND d.billed_name = o.customer_name AND d.billed_amount = o.amount LIMIT 1`).get() as { id: string }
    const res = await L.docs.verifyDocument(db, doc.id, "Mahima R", NOW)
    expect(res.status).toBe(200)
    if (res.status !== 200) return
    expect(res.result.checks.filter((c) => !c.ok)).toEqual([])
    expect(res.result.outcome).toBe("Verified")
  })
  it("flags a mismatched invoice and raises a DOCUMENT ticket", async () => {
    const doc = db.prepare(`SELECT d.id FROM documents d JOIN orders o ON o.order_id = d.order_id
        WHERE d.status = 'Pending' AND d.billed_amount != o.amount LIMIT 1`).get() as { id: string } | undefined
    expect(doc).toBeDefined()
    const res = await L.docs.verifyDocument(db, doc!.id, "Mahima R", NOW)
    if (res.status !== 200) throw new Error("expected 200")
    expect(res.result.outcome).toBe("Mismatch")
    expect(res.result.checks.find((c) => c.field === "Amount")?.ok).toBe(false)
    expect(res.result.ticket_id).toMatch(/^TKT-/)
  })
})

describe("regressions found by the TAT check and the API suite", () => {
  const make = (priority: "P1" | "P2" | "P3", amount = 500) =>
    L.tk.createTicket(db, { type: "SLA", rule_code: "SLA_RISK", title: "t", detail: "t", priority, created_at: NOW.toISOString(), actor: "System", amount })
  const err = (fn: () => unknown) => { try { fn(); return null } catch (e) { return (e as { status: number }).status } }

  it("escalating a P2 ticket makes it P1 and due within 4 hours (QA-BUG-10)", () => {
    const id = make("P2")
    const later = new Date(NOW.getTime() + 60 * 60_000)
    const t = L.tk.applyAction(db, id, { action: "escalate", note: "Courier hub not answering" }, "Mahima R", "agent", later)
    expect(t.priority).toBe("P1")
    expect(Date.parse(t.due_at)).toBe(later.getTime() + 4 * 3600_000)
  })
  it("escalating never gives a ticket more time than it had", () => {
    const id = make("P1") // due NOW + 4 h
    const later = new Date(NOW.getTime() + 3 * 3600_000)
    const t = L.tk.applyAction(db, id, { action: "escalate", note: "Courier hub not answering" }, "Mahima R", "agent", later)
    expect(Date.parse(t.due_at)).toBe(NOW.getTime() + 4 * 3600_000)
  })
  it("assign accepts only real people (API suite finding)", () => {
    const id = make("P2")
    expect(err(() => L.tk.applyAction(db, id, { action: "assign", owner: "Nobody Here" }, "Mahima R", "agent", NOW))).toBe(400)
    expect(L.tk.applyAction(db, id, { action: "assign", owner: "Priya K" }, "Mahima R", "agent", NOW).owner).toBe("Priya K")
  })
  it("sample remittance file uses the IST date at 03:30 IST (API-BUG-01)", () => {
    const early = new Date("2026-12-04T22:00:00Z") // 5 Dec, 03:30 IST
    const csv = L.recon.sampleRemittanceCsv(db, early)
    const dates = new Set(csv.trim().split("\n").slice(1).map((l) => l.split(",")[0]))
    expect([...dates]).toEqual(["2026-12-05"])
  })
  it("excess payments below ₹10,000 are P3 (QA-BUG-11)", () => {
    const pri = db.prepare("SELECT DISTINCT priority p FROM tickets WHERE rule_code = 'RECON_EXCESS' AND amount < 10000").all() as { p: string }[]
    expect(pri.length).toBeGreaterThan(0)
    expect(pri.map((r) => r.p)).toEqual(["P3"])
  })
})

describe("COD matching tolerance", () => {
  it("a difference of ₹1 or less is Matched; more than ₹1 is Short paid (TC-REC-02)", () => {
    const os = db.prepare(`SELECT order_id, awb, courier, amount FROM orders WHERE payment_mode = 'COD' AND status = 'Delivered'
        AND order_id NOT IN (SELECT order_id FROM recon_lines WHERE order_id IS NOT NULL) LIMIT 2`).all() as { order_id: string; awb: string; courier: string; amount: number }[]
    expect(os).toHaveLength(2)
    const csv = "remittance_date,courier,awb,cod_amount,utr\n" +
      `2026-12-05,${os[0].courier},${os[0].awb},${(os[0].amount - 1).toFixed(2)},UTRT1\n` +
      `2026-12-05,${os[1].courier},${os[1].awb},${(os[1].amount - 1.01).toFixed(2)},UTRT2`
    const res = L.recon.reconcile(db, csv, { filename: "tol.csv", actor: "Mahima R", now: NOW })
    const status = (id: string) => res.lines.find((l) => l.order_id === id)?.status
    expect(status(os[0].order_id)).toBe("Matched")
    expect(status(os[1].order_id)).toBe("Short paid")
  })
})

describe("COD amounts are never negative (QA-BUG-16)", () => {
  it("no remitted amount in the seeded runs is below zero", () => {
    const neg = db.prepare("SELECT COUNT(*) AS n FROM recon_lines WHERE remitted < 0").get() as { n: number }
    expect(neg.n).toBe(0)
  })

  it("the sample courier file never has an amount of zero or less, on 60 different days", () => {
    for (let d = 0; d < 60; d++) {
      const at = new Date(NOW.getTime() - d * 86_400_000)
      for (const line of L.recon.sampleRemittanceCsv(db, at).trim().split(/\r?\n/).slice(1)) {
        const amount = Number(line.split(",")[3])
        expect(amount).toBeGreaterThan(0)
      }
    }
  })

  it("a file with a negative or missing amount is refused with 400 and nothing is saved", () => {
    const before = (db.prepare("SELECT COUNT(*) AS n FROM recon_runs").get() as { n: number }).n
    for (const amount of ["-311.00", "", "abc"]) {
      const csv = `remittance_date,courier,awb,cod_amount,utr\n2026-12-05,Delhivery,DL0000000001,${amount},UTRX`
      expect(() => L.recon.reconcile(db, csv, { filename: "bad.csv", actor: "Mahima R", now: NOW })).toThrow(/Line 1: cod_amount/)
    }
    expect((db.prepare("SELECT COUNT(*) AS n FROM recon_runs").get() as { n: number }).n).toBe(before)
  })
})

describe("approval limit is ₹10,000 or more, not above (boundary)", () => {
  const flag = (amount: number) => {
    const id = L.tk.createTicket(db, {
      type: "RECON", rule_code: "RECON_SHORT", title: `Boundary ₹${amount}`, detail: "Approval boundary test",
      priority: "P2", created_at: NOW.toISOString(), actor: "test", amount,
    })
    return (db.prepare("SELECT needs_approval AS f FROM tickets WHERE id = ?").get(id) as { f: number }).f
  }
  it("exactly ₹10,000 needs approval", () => expect(flag(10000)).toBe(1))
  it("₹9,999.99 does not", () => expect(flag(9999.99)).toBe(0))
})
