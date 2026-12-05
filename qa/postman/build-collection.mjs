// Builds LastMileOpsDesk.postman_collection.json (Postman v2.1) from readable JavaScript.
// Test and pre-request scripts are written below as ordinary functions so they can be read and
// linted like code; this file only serialises them into the collection format Postman/Newman load.
//
//   node qa/postman/build-collection.mjs      (writes the collection next to this file)

import { writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"

const here = dirname(fileURLToPath(import.meta.url))

// ---------------------------------------------------------------- helpers
/** Function body -> array of script lines (what Postman stores in "exec"). */
function lines(fn) {
  if (!fn) return null
  const src = fn.toString()
  const body = src.slice(src.indexOf("{") + 1, src.lastIndexOf("}"))
  const rows = body.replace(/^\n/, "").replace(/\s+$/, "").split("\n")
  const indent = Math.min(...rows.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length))
  return rows.map((l) => l.slice(indent))
}

function url(path) {
  const [p, q] = path.split("?")
  const out = { raw: `{{baseUrl}}${path}`, host: ["{{baseUrl}}"], path: p.replace(/^\//, "").split("/") }
  if (q) out.query = q.split("&").map((kv) => { const [key, ...v] = kv.split("="); return { key, value: v.join("=") } })
  return out
}

const AGENT = (name = "Mahima R") => [{ key: "x-actor-role", value: "agent" }, { key: "x-actor-name", value: name }]
const CHECKER = [{ key: "x-actor-role", value: "checker" }]
const JSON_CT = { key: "Content-Type", value: "application/json" }
const CSV_CT = { key: "Content-Type", value: "text/csv" }

let seq = 0
/**
 * One request. `tests` and `pre` are functions whose bodies become the Postman scripts.
 * `body` is an object (sent as JSON) or a string (sent raw, e.g. "{{ordersCsv}}").
 */
function req(title, method, path, { headers = [], body, tests, pre, form, description } = {}) {
  seq++
  const name = `TC-API-${String(seq).padStart(3, "0")} ${title}`
  const request = { method, header: [...headers], url: url(path) }
  if (description) request.description = description
  if (form) {
    request.body = { mode: "formdata", formdata: form }
  } else if (body !== undefined) {
    const raw = typeof body === "string" ? body : JSON.stringify(body, null, 2)
    request.body = { mode: "raw", raw, options: { raw: { language: typeof body === "string" ? "text" : "json" } } }
    if (typeof body !== "string" && !request.header.some((h) => h.key === "Content-Type")) request.header.push(JSON_CT)
  }
  const event = []
  if (pre) event.push({ listen: "prerequest", script: { type: "text/javascript", exec: lines(pre) } })
  if (tests) event.push({ listen: "test", script: { type: "text/javascript", exec: lines(tests) } })
  return { name, event, request }
}

const folder = (name, description, item) => ({ name, description, item })

// ---------------------------------------------------------------- 00 Setup
const setup = folder("00 Setup", "Re-seed the demo database so every run starts from the same state.", [
  req("Reset demo data (re-seed for now)", "POST", "/api/system/reset", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("Reset acknowledged with a timestamp", () => {
        pm.expect(b.ok).to.eql(true)
        pm.expect(new Date(b.reset_at).toString()).to.not.eql("Invalid Date")
      })
    },
  }),
  req("Health check after reset", "GET", "/api/health", {
    tests: () => {
      pm.test("200 OK and JSON", () => {
        pm.response.to.have.status(200)
        pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json")
      })
      const b = pm.response.json()
      pm.test("API reports ok and a seed time", () => {
        pm.expect(b.ok).to.eql(true)
        pm.expect(b.seeded_at).to.be.a("string")
      })
      pm.test("Every table is loaded", () => {
        for (const k of ["orders", "tickets", "documents", "batches", "recon_runs", "history_orders"]) {
          pm.expect(b.counts[k], k).to.be.a("number").and.above(0)
        }
      })
      pm.collectionVariables.set("historyOrders", b.counts.history_orders)
    },
  }),
])

// ---------------------------------------------------------------- 01 Health & metrics
const metrics = folder("01 Health & metrics", "Live KPIs, the 2025 insights view and the SLA watch.", [
  req("Live overview metrics", "GET", "/api/metrics", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("Response has every section", () => {
        pm.expect(b).to.include.all.keys("as_of", "kpis", "daily", "by_type", "couriers", "agents", "attention")
      })
      pm.test("14-day trend has one point per day", () => pm.expect(b.daily).to.have.lengthOf(14))
      pm.test("Scorecard covers the 5 contracted couriers", () => {
        pm.expect(b.couriers.map((c) => c.courier).sort()).to.eql(["BlueDart", "Delhivery", "Ecom Express", "India Post", "XpressBees"])
      })
      pm.test("Team board lists the 3 agents", () => {
        pm.expect(b.agents.map((a) => a.agent)).to.eql(["Mahima R", "Priya K", "Priya S"])
      })
      pm.test("KPIs are internally consistent", () => {
        const k = b.kpis
        pm.expect(k.on_time_7d).to.be.within(0, 100)
        pm.expect(k.delivered_on_time_7d).to.be.at.most(k.delivered_7d)
        pm.expect(k.overdue_tickets).to.be.at.most(k.open_tickets)
        pm.expect(k.sla_breached + k.sla_at_risk).to.be.at.most(k.open_tickets)
      })
    },
  }),
  req("2025 history insights view", "GET", "/api/metrics?view=2025", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("Insights sections present", () => {
        pm.expect(b).to.include.all.keys("total", "monthly", "couriers", "regions", "reasons", "payment", "festive", "findings")
      })
      pm.test("Total equals history_orders from /api/health", () => {
        pm.expect(b.total).to.eql(Number(pm.collectionVariables.get("historyOrders")))
      })
      pm.test("At least one written finding", () => pm.expect(b.findings).to.be.an("array").that.is.not.empty)
    },
  }),
  req("Run the SLA watch", "POST", "/api/system/sla-watch", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("Returns created / upgraded / autoClosed counters", () => {
        for (const k of ["created", "upgraded", "autoClosed"]) pm.expect(b[k], k).to.be.a("number").and.at.least(0)
      })
    },
  }),
  req("SLA watch is idempotent (second run creates nothing)", "POST", "/api/system/sla-watch", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("No new, upgraded or closed tickets on a repeat run", () => {
        pm.expect(pm.response.json()).to.eql({ created: 0, upgraded: 0, autoClosed: 0 })
      })
    },
  }),
])

// ---------------------------------------------------------------- 02 Orders
const orders = folder("02 Orders", "Order list filters, detail and the COD-limit data rule.", [
  req("List orders (newest first)", "GET", "/api/orders?limit=20", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("Returns total and exactly 20 rows", () => {
        pm.expect(b.total).to.be.at.least(20)
        pm.expect(b.rows).to.have.lengthOf(20)
      })
      pm.test("Rows have order ID, AWB, amount and status", () => {
        for (const o of b.rows) {
          pm.expect(o.order_id).to.match(/^ORD-\d+$/)
          pm.expect(o.awb).to.be.a("string").and.not.empty
          pm.expect(o.amount).to.be.a("number").and.above(0)
          pm.expect(o.status).to.be.oneOf(["Placed", "Packed", "In transit", "Out for delivery", "Delivered", "Returned", "Cancelled"])
        }
      })
      pm.test("Sorted by order_date, newest first", () => {
        const d = b.rows.map((o) => o.order_date)
        pm.expect(d).to.eql([...d].sort().reverse())
      })
      pm.collectionVariables.set("orderId", b.rows[0].order_id)
    },
  }),
  req("Filter: Delivered by BlueDart", "GET", "/api/orders?status=Delivered&courier=BlueDart&limit=100", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("At least one match", () => pm.expect(b.rows).to.not.be.empty)
      pm.test("Every row matches both filters", () => {
        for (const o of b.rows) {
          pm.expect(o.status).to.eql("Delivered")
          pm.expect(o.courier).to.eql("BlueDart")
          pm.expect(o.delivered_at).to.be.a("string")
        }
      })
    },
  }),
  req("Rule: no COD order above the ₹50,000 COD limit", "GET", "/api/orders?payment=COD&limit=1000", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("All rows are COD", () => b.rows.forEach((o) => pm.expect(o.payment_mode).to.eql("COD")))
      pm.test("No COD order is above ₹50,000 (R12 / regression for bug #5)", () => {
        const over = b.rows.filter((o) => o.amount > 50000).map((o) => `${o.order_id} ₹${o.amount}`)
        pm.expect(over, over.join(", ")).to.be.empty
      })
    },
  }),
  req("Order detail with tickets, invoice and remittance", "GET", "/api/orders/{{orderId}}", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("Detail is for the requested order", () => pm.expect(b.order.order_id).to.eql(pm.collectionVariables.get("orderId")))
      pm.test("Has tickets, documents and recon arrays", () => {
        pm.expect(b.tickets).to.be.an("array")
        pm.expect(b.documents).to.be.an("array")
        pm.expect(b.recon).to.be.an("array")
      })
    },
  }),
  req("Unknown order returns 404", "GET", "/api/orders/ORD-000000", {
    tests: () => {
      pm.test("404 Not Found", () => pm.response.to.have.status(404))
      pm.test("Error names the order", () => pm.expect(pm.response.json().error).to.include("ORD-000000"))
    },
  }),
  req("Invalid status filter returns 400", "GET", "/api/orders?status=Lost", {
    tests: () => {
      pm.test("400 Bad Request", () => pm.response.to.have.status(400))
      const b = pm.response.json()
      pm.test("Validation error lists the bad field", () => {
        pm.expect(b.error).to.eql("Invalid request")
        pm.expect(b.issues.join(" ")).to.include("status")
      })
    },
  }),
])

// ---------------------------------------------------------------- 03 Tickets – life cycle
const lifecycle = folder("03 Tickets – life cycle", "Open -> assigned -> In progress -> Resolved for a ticket below ₹10,000, and the escalation path.", [
  req("Pick Open, unassigned SLA tickets below ₹10,000", "GET", "/api/tickets?status=Open&type=SLA&owner=unassigned", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("total matches rows", () => pm.expect(b.total).to.eql(b.rows.length))
      pm.test("Every row is an Open, unassigned SLA ticket", () => {
        for (const t of b.rows) {
          pm.expect(t.status).to.eql("Open")
          pm.expect(t.type).to.eql("SLA")
          pm.expect(t.owner).to.be.null
        }
      })
      const small = b.rows.filter((t) => t.amount < 10000)
      pm.test("At least 3 tickets below ₹10,000 to work with", () => pm.expect(small.length).to.be.at.least(3))
      pm.collectionVariables.set("simpleTicketId", small[0].id)
      pm.collectionVariables.set("escTicketId", small[1].id)
      pm.collectionVariables.set("openTicketId", small[2].id)
    },
  }),
  req("Assign ticket to Priya K", "PATCH", "/api/tickets/{{simpleTicketId}}", {
    headers: AGENT("Mahima R"), body: { action: "assign", owner: "Priya K" },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const { ticket, acted_as } = pm.response.json()
      pm.test("Owner is Priya K, status still Open", () => {
        pm.expect(ticket.owner).to.eql("Priya K")
        pm.expect(ticket.status).to.eql("Open")
      })
      pm.test("Acted as Mahima R (agent)", () => pm.expect(acted_as).to.eql({ name: "Mahima R", role: "agent" }))
    },
  }),
  req("Owner starts work -> In progress", "PATCH", "/api/tickets/{{simpleTicketId}}", {
    headers: AGENT("Priya K"), body: { action: "start" },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const { ticket } = pm.response.json()
      pm.test("Status In progress, started_at stamped, owner kept", () => {
        pm.expect(ticket.status).to.eql("In progress")
        pm.expect(ticket.started_at).to.be.a("string")
        pm.expect(ticket.owner).to.eql("Priya K")
      })
    },
  }),
  req("Resolve a ticket below ₹10,000 -> Resolved directly", "PATCH", "/api/tickets/{{simpleTicketId}}", {
    headers: AGENT("Priya K"), body: { action: "resolve", resolution_code: "Customer informed", note: "Called the customer and shared the new delivery date." },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const { ticket } = pm.response.json()
      pm.test("No approval needed below ₹10,000", () => {
        pm.expect(ticket.amount).to.be.below(10000)
        pm.expect(ticket.needs_approval).to.eql(0)
      })
      pm.test("Status Resolved with resolved_at, code and submitter", () => {
        pm.expect(ticket.status).to.eql("Resolved")
        pm.expect(ticket.resolved_at).to.be.a("string")
        pm.expect(ticket.resolution_code).to.eql("Customer informed")
        pm.expect(ticket.submitted_by).to.eql("Priya K")
        pm.expect(ticket.approved_by).to.be.null
      })
    },
  }),
  req("Ticket history records every step", "GET", "/api/tickets/{{simpleTicketId}}", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      const actions = b.history.map((h) => h.action)
      pm.test("History: created -> assigned -> started -> resolved, in order", () => {
        const idx = ["ticket.created", "ticket.assigned", "ticket.started", "ticket.resolved"].map((a) => actions.indexOf(a))
        pm.expect(idx.every((i) => i >= 0), actions.join(", ")).to.be.true
        pm.expect(idx).to.eql([...idx].sort((a, z) => a - z))
      })
      pm.test("Resolution logged against Priya K", () => {
        pm.expect(b.history.find((h) => h.action === "ticket.resolved").actor).to.eql("Priya K")
      })
      pm.test("Linked order is returned", () => pm.expect(b.order.order_id).to.eql(b.ticket.order_id))
    },
  }),
  req("Escalate an Open ticket -> Escalated, priority P1", "PATCH", "/api/tickets/{{escTicketId}}", {
    headers: AGENT("Mahima R"), body: { action: "escalate", note: "Courier not answering for two days, needs lead." },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const { ticket } = pm.response.json()
      pm.test("Status Escalated and priority raised to P1", () => {
        pm.expect(ticket.status).to.eql("Escalated")
        pm.expect(ticket.priority).to.eql("P1")
      })
    },
  }),
  req("Start an Escalated ticket -> In progress, actor becomes owner", "PATCH", "/api/tickets/{{escTicketId}}", {
    headers: AGENT("Mahima R"), body: { action: "start" },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const { ticket } = pm.response.json()
      pm.test("In progress and owned by Mahima R", () => {
        pm.expect(ticket.status).to.eql("In progress")
        pm.expect(ticket.owner).to.eql("Mahima R")
      })
    },
  }),
])

// ---------------------------------------------------------------- 04 Tickets – maker-checker
const makerChecker = folder("04 Tickets – maker-checker", "Tickets worth ₹10,000 or more need a second person (the checker) to approve the resolution.", [
  req("Setup: one-row-each seller file raises two high-value tickets", "POST", "/api/batches?commit=1", {
    headers: [CSV_CT, { key: "x-filename", value: "postman_high_value.csv" }], body: "{{highValueCsv}}",
    description: "Two COD rows worth ₹60,000 each break R12 (COD above ₹50,000). Each is held as a VALIDATION ticket worth ₹60,000, so the maker-checker tests always have fresh high-value tickets.",
    pre: () => {
      // "Today" for the validator is the IST calendar day.
      const today = new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10)
      const stamp = Date.now()
      const header = "order_id,order_date,customer_name,city,pincode,category,quantity,unit_price,discount_pct,payment_mode,courier"
      const rows = [1, 2].map((n) => `ORD-PM${stamp}${n},${today},Postman Checker ${n},Chennai,600001,Electronics,1,60000,0,COD,BlueDart`)
      pm.collectionVariables.set("highValueCsv", [header, ...rows].join("\n"))
    },
    tests: () => {
      pm.test("201 Created", () => pm.response.to.have.status(201))
      const b = pm.response.json()
      pm.test("Both rows held under R12 (COD above limit)", () => {
        pm.expect(b.report.valid).to.eql(0)
        pm.expect(b.report.invalid).to.eql(2)
        pm.expect(b.report.byRule).to.eql({ R12: 2 })
      })
      pm.test("One ticket per held row", () => pm.expect(b.ticket_ids).to.have.lengthOf(2))
    },
  }),
  req("Rule: approval flag set exactly for tickets of ₹10,000+; pick two", "GET", "/api/tickets?limit=1000", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const rows = pm.response.json().rows
      pm.test("needs_approval = 1 if and only if amount >= ₹10,000 (all tickets)", () => {
        const wrong = rows.filter((t) => t.needs_approval !== (t.amount >= 10000 ? 1 : 0)).map((t) => `${t.id} ₹${t.amount} flag=${t.needs_approval}`)
        pm.expect(wrong, wrong.join("; ")).to.be.empty
      })
      const hv = rows.filter((t) => t.status === "Open" && t.owner === null && t.amount >= 10000)
      pm.test("At least two Open, unassigned tickets of ₹10,000+", () => pm.expect(hv.length).to.be.at.least(2))
      const codes = { VALIDATION: "Confirmed with seller", SLA: "Customer informed", DOCUMENT: "Verified with seller", RECON: "Data error corrected" }
      pm.collectionVariables.set("hvTicketA", hv[0].id)
      pm.collectionVariables.set("hvCodeA", codes[hv[0].type])
      pm.collectionVariables.set("hvTicketB", hv[1].id)
      pm.collectionVariables.set("hvCodeB", codes[hv[1].type])
    },
  }),
  req("Maker (Mahima R) starts high-value ticket A", "PATCH", "/api/tickets/{{hvTicketA}}", {
    headers: AGENT("Mahima R"), body: { action: "start" },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("In progress, owned by Mahima R", () => {
        const { ticket } = pm.response.json()
        pm.expect(ticket.status).to.eql("In progress")
        pm.expect(ticket.owner).to.eql("Mahima R")
      })
    },
  }),
  req("Resolve a ₹10,000+ ticket -> Pending approval (not Resolved)", "PATCH", "/api/tickets/{{hvTicketA}}", {
    headers: AGENT("Mahima R"), body: { action: "resolve", resolution_code: "{{hvCodeA}}", note: "Checked with the team and the seller, ready to close." },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const { ticket } = pm.response.json()
      pm.test("Status is Pending approval", () => pm.expect(ticket.status).to.eql("Pending approval"))
      pm.test("Not closed yet: resolved_at empty, no approver", () => {
        pm.expect(ticket.resolved_at).to.be.null
        pm.expect(ticket.approved_by).to.be.null
      })
      pm.test("Maker recorded as submitter", () => pm.expect(ticket.submitted_by).to.eql("Mahima R"))
    },
  }),
  req("Agent cannot approve -> 403", "PATCH", "/api/tickets/{{hvTicketA}}", {
    headers: AGENT("Priya K"), body: { action: "approve" },
    tests: () => {
      pm.test("403 Forbidden", () => pm.response.to.have.status(403))
      pm.test("Explains only a checker can approve", () => pm.expect(pm.response.json().error).to.eql("Only a checker can approve or reject"))
    },
  }),
  req("Checker reject with a 5-character note -> 400", "PATCH", "/api/tickets/{{hvTicketA}}", {
    headers: CHECKER, body: { action: "reject", note: "wrong" },
    tests: () => {
      pm.test("400 Bad Request", () => pm.response.to.have.status(400))
      pm.test("Note length rule explained", () => pm.expect(pm.response.json().error).to.eql("note must be at least 10 characters"))
    },
  }),
  req("Checker rejects -> back to In progress with the reason", "PATCH", "/api/tickets/{{hvTicketA}}", {
    headers: CHECKER, body: { action: "reject", note: "Attach the seller's written confirmation first." },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const { ticket, acted_as } = pm.response.json()
      pm.test("Back to In progress with the maker still owner", () => {
        pm.expect(ticket.status).to.eql("In progress")
        pm.expect(ticket.owner).to.eql("Mahima R")
      })
      pm.test("Rejection reason stored", () => pm.expect(ticket.resolution_note).to.match(/^Rejected by Divya N \(Team Lead\): /))
      pm.test("Acted as the checker", () => pm.expect(acted_as).to.eql({ name: "Divya N (Team Lead)", role: "checker" }))
    },
  }),
  req("Maker resubmits -> Pending approval again", "PATCH", "/api/tickets/{{hvTicketA}}", {
    headers: AGENT("Mahima R"), body: { action: "resolve", resolution_code: "{{hvCodeA}}", note: "Seller confirmation attached as asked by the lead." },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("Pending approval", () => pm.expect(pm.response.json().ticket.status).to.eql("Pending approval"))
    },
  }),
  req("Checker approves another person's resolution -> Resolved", "PATCH", "/api/tickets/{{hvTicketA}}", {
    headers: CHECKER, body: { action: "approve", note: "Looks good." },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const { ticket } = pm.response.json()
      pm.test("Resolved, approved by the checker, submitted by the maker", () => {
        pm.expect(ticket.status).to.eql("Resolved")
        pm.expect(ticket.approved_by).to.eql("Divya N (Team Lead)")
        pm.expect(ticket.submitted_by).to.eql("Mahima R")
        pm.expect(ticket.resolved_at).to.be.a("string")
      })
    },
  }),
  req("Audit trail of ticket A shows the full maker-checker loop", "GET", "/api/tickets/{{hvTicketA}}", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const h = pm.response.json().history.map((x) => `${x.action}|${x.actor}`)
      pm.test("started -> submitted -> rejected -> submitted -> approved, by the right people", () => {
        pm.expect(h.slice(-5)).to.eql([
          "ticket.started|Mahima R",
          "ticket.submitted_for_approval|Mahima R",
          "ticket.rejected|Divya N (Team Lead)",
          "ticket.submitted_for_approval|Mahima R",
          "ticket.approved|Divya N (Team Lead)",
        ])
      })
    },
  }),
  req("Checker starts high-value ticket B", "PATCH", "/api/tickets/{{hvTicketB}}", {
    headers: CHECKER, body: { action: "start" },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("In progress, owned by the checker", () => {
        const { ticket } = pm.response.json()
        pm.expect(ticket.status).to.eql("In progress")
        pm.expect(ticket.owner).to.eql("Divya N (Team Lead)")
      })
    },
  }),
  req("Checker resolves ticket B herself -> Pending approval", "PATCH", "/api/tickets/{{hvTicketB}}", {
    headers: CHECKER, body: { action: "resolve", resolution_code: "{{hvCodeB}}", note: "Resolved by the team lead directly with the seller." },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const { ticket } = pm.response.json()
      pm.test("Pending approval, submitted by the checker", () => {
        pm.expect(ticket.status).to.eql("Pending approval")
        pm.expect(ticket.submitted_by).to.eql("Divya N (Team Lead)")
      })
    },
  }),
  req("Checker approving her own submission -> 403", "PATCH", "/api/tickets/{{hvTicketB}}", {
    headers: CHECKER, body: { action: "approve" },
    tests: () => {
      pm.test("403 Forbidden", () => pm.response.to.have.status(403))
      pm.test("Four-eyes rule explained", () => pm.expect(pm.response.json().error).to.eql("You cannot approve your own resolution"))
    },
  }),
])

// ---------------------------------------------------------------- 05 Tickets – negative
const negative = folder("05 Tickets – negative", "Every guard in the ticket life cycle returns the right status and a readable error.", [
  req("Unknown ticket -> 404", "PATCH", "/api/tickets/TKT-9999", {
    headers: AGENT(), body: { action: "start" },
    tests: () => {
      pm.test("404 Not Found", () => pm.response.to.have.status(404))
      pm.test("Error names the ticket", () => pm.expect(pm.response.json().error).to.eql("Ticket TKT-9999 not found"))
    },
  }),
  req("Unknown action -> 400 with validation issues", "PATCH", "/api/tickets/{{openTicketId}}", {
    headers: AGENT(), body: { action: "close" },
    tests: () => {
      pm.test("400 Bad Request", () => pm.response.to.have.status(400))
      const b = pm.response.json()
      pm.test("Zod error shape: error + issues[]", () => {
        pm.expect(b.error).to.eql("Invalid request")
        pm.expect(b.issues).to.be.an("array").that.is.not.empty
        pm.expect(b.issues[0]).to.include("action")
      })
    },
  }),
  req("Resolve with a 5-character note -> 400", "PATCH", "/api/tickets/{{escTicketId}}", {
    headers: AGENT("Mahima R"), body: { action: "resolve", resolution_code: "Customer informed", note: "fixed" },
    tests: () => {
      pm.test("400 Bad Request", () => pm.response.to.have.status(400))
      pm.test("Note length rule explained", () => pm.expect(pm.response.json().error).to.eql("note must be at least 10 characters"))
    },
  }),
  req("Resolve with a reason code from another ticket type -> 400", "PATCH", "/api/tickets/{{escTicketId}}", {
    headers: AGENT("Mahima R"), body: { action: "resolve", resolution_code: "Duplicate removed", note: "Using a VALIDATION code on an SLA ticket." },
    tests: () => {
      pm.test("400 Bad Request", () => pm.response.to.have.status(400))
      pm.test("Error lists the valid SLA codes", () => {
        pm.expect(pm.response.json().error).to.eql("resolution_code must be one of: Courier escalated, Customer informed, Re-shipped, Delivered")
      })
    },
  }),
  req("Non-owner agent resolves -> 403", "PATCH", "/api/tickets/{{escTicketId}}", {
    headers: AGENT("Priya S"), body: { action: "resolve", resolution_code: "Customer informed", note: "Trying to close someone else's ticket." },
    tests: () => {
      pm.test("403 Forbidden", () => pm.response.to.have.status(403))
      pm.test("Error names the owner", () => pm.expect(pm.response.json().error).to.eql("Only the owner (Mahima R) can resolve this ticket"))
    },
  }),
  req("Start an In progress ticket -> 409", "PATCH", "/api/tickets/{{escTicketId}}", {
    headers: AGENT("Mahima R"), body: { action: "start" },
    tests: () => {
      pm.test("409 Conflict", () => pm.response.to.have.status(409))
      pm.test("Error states the current status", () => pm.expect(pm.response.json().error).to.eql("Cannot start a ticket that is In progress"))
    },
  }),
  req("Resolve an Open ticket (never started) -> 409", "PATCH", "/api/tickets/{{openTicketId}}", {
    headers: AGENT("Mahima R"), body: { action: "resolve", resolution_code: "Customer informed", note: "Skipping the start step on purpose." },
    tests: () => {
      pm.test("409 Conflict", () => pm.response.to.have.status(409))
      pm.test("Error explains only In progress can be resolved", () => {
        pm.expect(pm.response.json().error).to.eql("Only an In progress ticket can be resolved (this one is Open)")
      })
    },
  }),
  req("Escalate a Resolved ticket -> 409", "PATCH", "/api/tickets/{{simpleTicketId}}", {
    headers: AGENT("Priya K"), body: { action: "escalate", note: "Trying to reopen a closed ticket." },
    tests: () => {
      pm.test("409 Conflict", () => pm.response.to.have.status(409))
      pm.test("Error states it is Resolved", () => pm.expect(pm.response.json().error).to.eql("Cannot escalate a ticket that is Resolved"))
    },
  }),
  req("Checker approves a ticket that is not Pending approval -> 409", "PATCH", "/api/tickets/{{escTicketId}}", {
    headers: CHECKER, body: { action: "approve" },
    tests: () => {
      pm.test("409 Conflict", () => pm.response.to.have.status(409))
      pm.test("Error states the current status", () => pm.expect(pm.response.json().error).to.eql("Ticket is In progress, not Pending approval"))
    },
  }),
  req("Unknown role/name headers fall back to the default agent", "PATCH", "/api/tickets/{{openTicketId}}", {
    headers: [{ key: "x-actor-role", value: "admin" }, { key: "x-actor-name", value: "Mallory" }], body: { action: "assign", owner: "Priya S" },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("Not elevated: acted as Mahima R, agent", () => pm.expect(pm.response.json().acted_as).to.eql({ name: "Mahima R", role: "agent" }))
    },
  }),
])

// ---------------------------------------------------------------- 06 Seller file (batches)
const batches = folder("06 Seller file (batches)", "Daily seller order file: dry run, commit, one ticket per held row, and the 12 validation rules R01-R12.", [
  req("Download today's sample seller file", "GET", "/api/samples/orders-batch.csv", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("Served as a CSV attachment", () => {
        pm.expect(pm.response.headers.get("Content-Type")).to.include("text/csv")
        pm.expect(pm.response.headers.get("Content-Disposition")).to.match(/^attachment; filename="kaveri_orders_\d{4}-\d{2}-\d{2}\.csv"$/)
      })
      const text = pm.response.text()
      const rows = text.trim().split("\n")
      pm.test("Header has the 11 expected columns", () => {
        pm.expect(rows[0]).to.eql("order_id,order_date,customer_name,city,pincode,category,quantity,unit_price,discount_pct,payment_mode,courier")
      })
      pm.test("52 data rows (40 good + 1 bad per rule)", () => pm.expect(rows.length - 1).to.eql(52))
      pm.collectionVariables.set("ordersCsv", text)
    },
  }),
  req("Dry run validates without saving", "POST", "/api/batches", {
    headers: [CSV_CT, { key: "x-filename", value: "kaveri_orders_sample.csv" }], body: "{{ordersCsv}}",
    pre: () => {
      // Snapshot table counts so the next request can prove the dry run saved nothing.
      pm.sendRequest(pm.variables.replaceIn("{{baseUrl}}/api/health"), (err, res) => {
        if (!err) pm.collectionVariables.set("countsBeforeDryRun", JSON.stringify(res.json().counts))
      })
    },
    tests: () => {
      pm.test("200 OK (not 201: nothing created)", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("committed=false, no batch ID, no tickets", () => {
        pm.expect(b.committed).to.eql(false)
        pm.expect(b.batch_id).to.be.null
        pm.expect(b.ticket_ids).to.eql([])
      })
      pm.test("52 rows: 40 valid, 12 held", () => {
        pm.expect(b.report.total).to.eql(52)
        pm.expect(b.report.valid).to.eql(40)
        pm.expect(b.report.invalid).to.eql(12)
        pm.expect(b.report.missingColumns).to.eql([])
      })
      const rules = ["R01", "R02", "R03", "R04", "R05", "R06", "R07", "R08", "R09", "R10", "R11", "R12"]
      for (const r of rules) {
        pm.test(`byRule includes ${r}`, () => pm.expect(b.report.byRule[r], r).to.be.at.least(1))
      }
      pm.test("Each held row carries errors and no order; each good row an order and no errors", () => {
        for (const row of b.report.rows) {
          if (row.errors.length) pm.expect(row.order, `row ${row.row}`).to.be.null
          else pm.expect(row.order, `row ${row.row}`).to.be.an("object")
        }
      })
      pm.test("Messy-but-valid values were auto-fixed (e.g. dates, ₹ amounts, city spellings)", () => {
        pm.expect(b.report.autoFixed).to.be.above(0)
      })
    },
  }),
  req("Dry run left the database unchanged", "GET", "/api/health", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const before = JSON.parse(pm.collectionVariables.get("countsBeforeDryRun"))
      const now = pm.response.json().counts
      pm.test("batches, orders and tickets counts unchanged", () => {
        pm.expect(now.batches).to.eql(before.batches)
        pm.expect(now.orders).to.eql(before.orders)
        pm.expect(now.tickets).to.eql(before.tickets)
      })
    },
  }),
  req("Commit the file -> 201, good rows saved, bad rows ticketed", "POST", "/api/batches?commit=1", {
    headers: [CSV_CT, { key: "x-filename", value: "kaveri_orders_sample.csv" }], body: "{{ordersCsv}}",
    tests: () => {
      pm.test("201 Created", () => pm.response.to.have.status(201))
      const b = pm.response.json()
      pm.test("committed=true with a batch ID", () => {
        pm.expect(b.committed).to.eql(true)
        pm.expect(b.batch_id).to.match(/^BATCH-\d{4}$/)
      })
      pm.test("Exactly one VALIDATION ticket per held row", () => {
        pm.expect(b.ticket_ids).to.have.lengthOf(b.report.invalid)
        pm.expect(new Set(b.ticket_ids).size).to.eql(b.ticket_ids.length)
      })
      pm.collectionVariables.set("batchId", b.batch_id)
      pm.collectionVariables.set("batchInvalid", b.report.invalid)
      pm.collectionVariables.set("batchFirstRules", JSON.stringify(b.report.rows.filter((r) => r.errors.length).map((r) => [r.row, r.errors[0].code])))
    },
  }),
  req("Held rows are in the work queue as Open VALIDATION tickets", "GET", "/api/tickets?type=VALIDATION&q={{batchId}}", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const rows = pm.response.json().rows
      const expected = JSON.parse(pm.collectionVariables.get("batchFirstRules"))
      pm.test("One ticket per held row of this batch", () => pm.expect(rows.length).to.eql(Number(pm.collectionVariables.get("batchInvalid"))))
      pm.test("Each ticket: Open, unassigned, P2, linked to the batch and row", () => {
        for (const t of rows) {
          pm.expect(t.status).to.eql("Open")
          pm.expect(t.owner).to.be.null
          pm.expect(t.priority).to.eql("P2")
          pm.expect(t.ref_id).to.eql(pm.collectionVariables.get("batchId"))
          pm.expect(t.raw_json).to.be.a("string")
        }
      })
      pm.test("Ticket rule code = first error of its row", () => {
        const got = rows.map((t) => [t.row_no, t.rule_code]).sort((a, z) => a[0] - z[0])
        pm.expect(got).to.eql(expected.sort((a, z) => a[0] - z[0]))
      })
    },
  }),
  req("Re-sending the same file: every order ID is now a duplicate (R02)", "POST", "/api/batches", {
    headers: [CSV_CT], body: "{{ordersCsv}}",
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const r = pm.response.json().report
      pm.test("No row is accepted the second time", () => pm.expect(r.valid).to.eql(0))
      pm.test("The 40 previously accepted rows are flagged R02", () => pm.expect(r.byRule.R02).to.be.at.least(40))
    },
  }),
  req("Multipart upload of a stale file (dry run)", "POST", "/api/batches", {
    form: [{ key: "file", type: "file", src: "fixtures/stale-orders.csv" }],
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const r = pm.response.json().report
      pm.test("3 rows read from the multipart field", () => pm.expect(r.total).to.eql(3))
      pm.test("Every row is older than 30 days (R05); errors add up per row (+R08 unknown city, +R10 unknown courier)", () => {
        pm.expect(r.valid).to.eql(0)
        pm.expect(r.rows.map((x) => x.errors.map((e) => e.code).join("+"))).to.eql(["R05", "R05+R08", "R05+R10"])
      })
    },
  }),
  req("Empty file -> 400", "POST", "/api/batches", {
    headers: [CSV_CT], body: " ",
    tests: () => {
      pm.test("400 Bad Request", () => pm.response.to.have.status(400))
      pm.test("Error says the file is empty", () => pm.expect(pm.response.json().error).to.eql("The file is empty"))
    },
  }),
  req("File with missing columns -> 400", "POST", "/api/batches", {
    headers: [CSV_CT], body: "order_id,customer_name\nORD-1,Test Person",
    tests: () => {
      pm.test("400 Bad Request", () => pm.response.to.have.status(400))
      pm.test("Error lists the missing columns", () => {
        const e = pm.response.json().error
        pm.expect(e).to.match(/^Missing column\(s\): /)
        for (const c of ["order_date", "city", "pincode", "courier"]) pm.expect(e).to.include(c)
      })
    },
  }),
])

// ---------------------------------------------------------------- 07 Invoice OCR
const ocr = folder("07 Invoice OCR", "Seller invoices for COD orders above ₹3,000 are read with OCR (Tesseract) and compared with the order. OCR requests are allowed up to 15 s.", [
  req("List pending invoices; pick one clean and one with a wrong amount", "GET", "/api/documents?status=Pending", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("All rows Pending and not yet checked", () => {
        for (const d of b.rows) {
          pm.expect(d.status).to.eql("Pending")
          pm.expect(d.checked).to.eql(false)
        }
      })
      pm.test("Every invoice is for a COD order above ₹3,000", () => {
        b.rows.forEach((d) => pm.expect(d.amount, d.id).to.be.above(3000))
      })
      const clean = b.rows.find((d) => d.billed_order_ref === d.order_id && d.billed_name === d.customer_name && d.billed_amount === d.amount)
      const wrongAmount = b.rows.find((d) => d.billed_order_ref === d.order_id && d.billed_name === d.customer_name && d.billed_amount !== d.amount)
      pm.test("Found a clean invoice and one with a wrong amount", () => {
        pm.expect(clean, "clean invoice").to.be.an("object")
        pm.expect(wrongAmount, "wrong-amount invoice").to.be.an("object")
      })
      pm.collectionVariables.set("docClean", clean.id)
      pm.collectionVariables.set("docWrong", wrongAmount.id)
    },
  }),
  req("Invoice image is a PNG", "GET", "/api/documents/{{docClean}}/image", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("Content-Type image/png", () => pm.expect(pm.response.headers.get("Content-Type")).to.include("image/png"))
      pm.test("Body is not empty", () => pm.expect(pm.response.responseSize).to.be.above(1000))
    },
  }),
  req("(OCR) Verify a clean invoice -> Verified", "POST", "/api/documents/{{docClean}}/verify", {
    headers: AGENT("Priya S"),
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("OCR finishes within 15 s", () => pm.expect(pm.response.responseTime).to.be.below(15000))
      const b = pm.response.json()
      pm.test("Outcome Verified, no ticket raised", () => {
        pm.expect(b.outcome).to.eql("Verified")
        pm.expect(b.ticket_id).to.be.null
      })
      pm.test("All three checks pass: order reference, customer name, amount", () => {
        pm.expect(b.checks.map((c) => c.field)).to.eql(["Order reference", "Customer name", "Amount"])
        b.checks.forEach((c) => pm.expect(c.ok, `${c.field}: expected ${c.expected}, found ${c.found}`).to.be.true)
      })
      pm.test("OCR metadata returned", () => {
        pm.expect(b.ocr.confidence).to.be.a("number")
        pm.expect(b.ocr.source).to.eql("seller invoice")
      })
    },
  }),
  req("(OCR) Verify an invoice with a wrong amount -> Mismatch + DOCUMENT ticket", "POST", "/api/documents/{{docWrong}}/verify", {
    headers: AGENT("Priya S"),
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("OCR finishes within 15 s", () => pm.expect(pm.response.responseTime).to.be.below(15000))
      const b = pm.response.json()
      pm.test("Outcome Mismatch with a ticket", () => {
        pm.expect(b.outcome).to.eql("Mismatch")
        pm.expect(b.ticket_id).to.match(/^TKT-\d+$/)
      })
      pm.test("Only the Amount check fails", () => {
        const failed = b.checks.filter((c) => !c.ok).map((c) => c.field)
        pm.expect(failed).to.eql(["Amount"])
      })
      pm.collectionVariables.set("docTicketId", b.ticket_id)
    },
  }),
  req("Mismatch ticket is a P2 DOCUMENT ticket for the order", "GET", "/api/tickets/{{docTicketId}}", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const t = pm.response.json().ticket
      pm.test("Type DOCUMENT, rule DOC_MISMATCH, P2, Open", () => {
        pm.expect(t.type).to.eql("DOCUMENT")
        pm.expect(t.rule_code).to.eql("DOC_MISMATCH")
        pm.expect(t.priority).to.eql("P2")
        pm.expect(t.status).to.eql("Open")
      })
      pm.test("Ticket points back to the document", () => pm.expect(t.ref_id).to.eql(pm.collectionVariables.get("docWrong")))
    },
  }),
  req("Verified invoice releases the order (Placed -> Packed)", "GET", "/api/documents/{{docClean}}", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("Document Verified and stamped with checker", () => {
        pm.expect(b.document.status).to.eql("Verified")
        pm.expect(b.document.checked_by).to.eql("Priya S")
        pm.expect(b.ocr).to.be.an("object")
      })
      pm.test("Order moved to Packed", () => pm.expect(b.order.status).to.eql("Packed"))
    },
  }),
  req("Upload a non-image scan for OCR -> 415", "POST", "/api/documents/{{docWrong}}/verify", {
    form: [{ key: "image", type: "file", src: "fixtures/stale-orders.csv" }],
    tests: () => {
      pm.test("415 Unsupported Media Type", () => pm.response.to.have.status(415))
      pm.test("Error says PNG or JPG only", () => pm.expect(pm.response.json().error).to.eql("image must be a PNG or JPG"))
    },
  }),
  req("Verify an already-checked invoice -> 409", "POST", "/api/documents/{{docClean}}/verify", {
    tests: () => {
      pm.test("409 Conflict", () => pm.response.to.have.status(409))
      pm.test("Error says it was already checked", () => {
        pm.expect(pm.response.json().error).to.eql(`Document ${pm.collectionVariables.get("docClean")} was already checked (Verified)`)
      })
    },
  }),
])

// ---------------------------------------------------------------- 08 COD reconciliation
const recon = folder("08 COD reconciliation", "Courier COD remittance file matched to delivered COD orders by AWB; every gap becomes a RECON ticket.", [
  req("Download today's sample remittance file", "GET", "/api/samples/remittance.csv", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("Served as a CSV attachment", () => {
        pm.expect(pm.response.headers.get("Content-Type")).to.include("text/csv")
        pm.expect(pm.response.headers.get("Content-Disposition")).to.match(/filename="cod_remittance_\d{4}-\d{2}-\d{2}\.csv"/)
      })
      const text = pm.response.text()
      const rows = text.trim().split("\n")
      pm.test("Header is remittance_date,courier,awb,cod_amount,utr", () => pm.expect(rows[0]).to.eql("remittance_date,courier,awb,cod_amount,utr"))
      pm.test("Has data rows", () => pm.expect(rows.length).to.be.above(1))
      const fileDay = pm.response.headers.get("Content-Disposition").match(/(\d{4}-\d{2}-\d{2})/)[1]
      // OPEN BUG API-BUG-01: lines are stamped with the UTC day, the file name with the IST day.
      // Fails between 00:00 and 05:30 IST until recon.ts sampleRemittanceCsv uses the IST day.
      pm.test("remittance_date on every line = the file's IST date (regression for API-BUG-01)", () => {
        const days = [...new Set(rows.slice(1).map((r) => r.split(",")[0]))]
        pm.expect(days).to.eql([fileDay])
      })
      pm.collectionVariables.set("remitCsv", text)
      pm.collectionVariables.set("remitLines", rows.length - 1)
    },
  }),
  req("Upload remittance -> 201 with match summary", "POST", "/api/reconciliation", {
    headers: [CSV_CT, { key: "x-filename", value: "cod_remittance_sample.csv" }], body: "{{remitCsv}}",
    tests: () => {
      pm.test("201 Created", () => pm.response.to.have.status(201))
      const b = pm.response.json()
      const s = b.summary
      pm.test("Run ID returned", () => pm.expect(b.run_id).to.match(/^RECON-\d{4}$/))
      pm.test("Every line of the file is classified", () => {
        pm.expect(s.lines).to.eql(Number(pm.collectionVariables.get("remitLines")))
        pm.expect(s.matched + s.short_paid + s.excess_paid + s.unknown + s.duplicate).to.eql(s.lines)
        pm.expect(b.lines).to.have.lengthOf(s.lines + s.not_remitted)
      })
      pm.test("The sample's fake AWB is reported as Unknown AWB", () => pm.expect(s.unknown).to.eql(1))
      pm.test("Most lines match", () => pm.expect(s.matched).to.be.above(s.lines / 2))
      pm.test("Expected total = sum of expected amounts on matched/short/excess/not-remitted lines", () => {
        const exp = b.lines.filter((l) => !["Unknown AWB", "Duplicate"].includes(l.status)).reduce((a, l) => a + l.expected, 0)
        pm.expect(s.expected_total).to.be.closeTo(exp, 0.01)
      })
      pm.test("At most one ticket per gap (and at least the Unknown AWB one)", () => {
        const gaps = s.short_paid + s.excess_paid + s.not_remitted + s.unknown
        pm.expect(b.ticket_ids.length).to.be.within(1, gaps)
      })
      pm.collectionVariables.set("reconRunId", b.run_id)
      pm.collectionVariables.set("reconPaid", s.matched + s.short_paid + s.excess_paid)
      pm.collectionVariables.set("reconMatched", s.matched)
    },
  }),
  req("Run detail lists every line with its status", "GET", "/api/reconciliation/{{reconRunId}}", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const b = pm.response.json()
      pm.test("Run header matches the upload summary", () => {
        pm.expect(b.run.id).to.eql(pm.collectionVariables.get("reconRunId"))
        pm.expect(b.run.matched).to.eql(Number(pm.collectionVariables.get("reconMatched")))
      })
      pm.test("Line statuses come from the allowed set", () => {
        b.lines.forEach((l) => pm.expect(l.status).to.be.oneOf(["Matched", "Short paid", "Excess paid", "Unknown AWB", "Duplicate", "Not remitted"]))
      })
    },
  }),
  req("Same file again: paid lines become Duplicate, no duplicate tickets", "POST", "/api/reconciliation", {
    headers: [CSV_CT], body: "{{remitCsv}}",
    tests: () => {
      pm.test("201 Created", () => pm.response.to.have.status(201))
      const b = pm.response.json()
      pm.test("Nothing is matched twice", () => pm.expect(b.summary.matched).to.eql(0))
      pm.test("Every line paid in the first run is now a Duplicate", () => {
        pm.expect(b.summary.duplicate).to.eql(Number(pm.collectionVariables.get("reconPaid")))
      })
      pm.test("Only the new Unknown AWB ticket is raised (open RECON tickets are not duplicated, bug #1)", () => {
        pm.expect(b.ticket_ids).to.have.lengthOf(1)
      })
    },
  }),
  req("Empty remittance file -> 400", "POST", "/api/reconciliation", {
    headers: [CSV_CT], body: "remittance_date,courier,awb,cod_amount,utr\n",
    tests: () => {
      pm.test("400 Bad Request", () => pm.response.to.have.status(400))
      pm.test("Error says the file has no rows", () => pm.expect(pm.response.json().error).to.eql("The file has no rows"))
    },
  }),
])

// ---------------------------------------------------------------- 09 Reports
const reports = folder("09 Reports", "CSV exports for the team lead, plus the JSON variants.", [
  req("Open tickets report (CSV)", "GET", "/api/reports/open-tickets.csv", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("text/csv attachment named open-tickets_<date>.csv", () => {
        pm.expect(pm.response.headers.get("Content-Type")).to.include("text/csv")
        pm.expect(pm.response.headers.get("Content-Disposition")).to.match(/^attachment; filename="open-tickets_\d{4}-\d{2}-\d{2}\.csv"$/)
      })
      pm.test("Header row", () => {
        pm.expect(pm.response.text().split("\n")[0]).to.eql("id,type,rule_code,priority,status,owner,order_id,title,created_at,due_at,amount,age_hours,tat_state")
      })
    },
  }),
  req("Open tickets report (JSON) excludes resolved work", "GET", "/api/reports/open-tickets.csv?format=json", {
    tests: () => {
      pm.test("200 OK and JSON", () => {
        pm.response.to.have.status(200)
        pm.expect(pm.response.headers.get("Content-Type")).to.include("application/json")
      })
      const rows = pm.response.json().rows
      pm.test("No Resolved ticket in the report", () => rows.forEach((r) => pm.expect(r.status).to.not.eql("Resolved")))
      pm.test("tat_state is OVERDUE, DUE SOON or ON TRACK", () => rows.forEach((r) => pm.expect(r.tat_state).to.be.oneOf(["OVERDUE", "DUE SOON", "ON TRACK"])))
      pm.test("Approved ticket A is gone; self-submitted ticket B is still open", () => {
        const ids = rows.map((r) => r.id)
        pm.expect(ids).to.not.include(pm.collectionVariables.get("hvTicketA"))
        pm.expect(ids).to.include(pm.collectionVariables.get("hvTicketB"))
      })
    },
  }),
  req("Courier scorecard (CSV)", "GET", "/api/reports/couriers.csv", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      pm.test("Content-Type text/csv", () => pm.expect(pm.response.headers.get("Content-Type")).to.include("text/csv"))
      const rows = pm.response.text().trim().split("\n")
      pm.test("Header + one row per courier (5)", () => {
        pm.expect(rows[0]).to.eql("courier,shipments,delivered,in_transit,returned,on_time_pct,avg_transit_days,open_breaches,cod_gap")
        pm.expect(rows.length - 1).to.eql(5)
      })
    },
  }),
  req("Audit log (JSON) records the maker-checker decisions", "GET", "/api/reports/audit.csv?format=json", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const rows = pm.response.json().rows
      const a = pm.collectionVariables.get("hvTicketA")
      pm.test("Newest first", () => {
        const at = rows.map((r) => r.at)
        pm.expect(at).to.eql([...at].sort().reverse())
      })
      pm.test("Approval of ticket A by the checker is logged", () => {
        pm.expect(rows.some((r) => r.entity_id === a && r.action === "ticket.approved" && r.actor === "Divya N (Team Lead)")).to.be.true
      })
      pm.test("Batch upload and remittance upload are logged", () => {
        pm.expect(rows.some((r) => r.action === "batch.uploaded" && r.entity_id === pm.collectionVariables.get("batchId"))).to.be.true
        pm.expect(rows.some((r) => r.action === "recon.uploaded" && r.entity_id === pm.collectionVariables.get("reconRunId"))).to.be.true
      })
    },
  }),
  req("Unknown report -> 404", "GET", "/api/reports/salaries.csv", {
    tests: () => {
      pm.test("404 Not Found", () => pm.response.to.have.status(404))
      pm.test("Error lists the available reports", () => {
        pm.expect(pm.response.json().error).to.eql("Unknown report. Use open-tickets.csv, couriers.csv or audit.csv")
      })
    },
  }),
])

// ---------------------------------------------------------------- 10 Regressions
const regressions = folder("10 Regressions", "Bugs found by this suite and by the TAT check, after their fixes. Each request would fail on the old code.", [
  req("Assign to someone who is not on the team -> 400", "PATCH", "/api/tickets/{{openTicketId}}", {
    headers: AGENT(), body: { action: "assign", owner: "Nobody Here" },
    tests: () => {
      pm.test("400 Bad Request", () => pm.response.to.have.status(400))
      pm.test("Error lists who can own a ticket", () => {
        const e = pm.response.json().error
        pm.expect(e).to.include("owner must be one of")
        pm.expect(e).to.include("Mahima R")
      })
    },
  }),
  req("Escalate a P2 ticket -> P1 and due within 4 hours", "PATCH", "/api/tickets/{{openTicketId}}", {
    headers: AGENT(), body: { action: "escalate", note: "Courier hub has not answered since morning." },
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const { ticket } = pm.response.json()
      pm.test("Escalated and P1", () => {
        pm.expect(ticket.status).to.eql("Escalated")
        pm.expect(ticket.priority).to.eql("P1")
      })
      pm.test("Due time is at most 4 hours from now (P1 TAT)", () => {
        pm.expect(Date.parse(ticket.due_at)).to.be.at.most(Date.now() + 4 * 3600 * 1000 + 60 * 1000)
      })
    },
  }),
  req("Excess COD payments below ₹10,000 are P3", "GET", "/api/tickets?type=RECON&limit=1000", {
    tests: () => {
      pm.test("200 OK", () => pm.response.to.have.status(200))
      const excess = pm.response.json().rows.filter((t) => t.rule_code === "RECON_EXCESS" && t.amount < 10000)
      pm.test("There is at least one such ticket", () => pm.expect(excess.length).to.be.above(0))
      pm.test("Every one of them is P3 (48 h TAT)", () => excess.forEach((t) => pm.expect(t.priority, t.id).to.eql("P3")))
    },
  }),
  req("Courier file with a negative amount -> 400", "POST", "/api/reconciliation", {
    headers: [CSV_CT], body: "remittance_date,courier,awb,cod_amount,utr\n2026-12-05,Delhivery,DL0000000001,-311.00,UTRNEG1\n",
    tests: () => {
      pm.test("400 Bad Request", () => pm.response.to.have.status(400))
      pm.test("Error names the line and the amount", () => {
        const e = pm.response.json().error
        pm.expect(e).to.include("Line 1")
        pm.expect(e).to.include("-311.00")
      })
    },
  }),
])

// ---------------------------------------------------------------- collection
const collection = {
  info: {
    _postman_id: "6f1d7c2e-4b7a-4f0e-9a51-3c8d2e7f1a40",
    name: "Last Mile Ops Desk – API tests",
    description: [
      "API test suite for Last Mile Ops Desk (order back-office demo for an Indian online seller; all data simulated).",
      "",
      "Run top to bottom: 00 Setup re-seeds the database, later folders chain IDs through collection variables.",
      "Acting user: header x-actor-role (agent | checker) and x-actor-name (Mahima R | Priya K | Priya S).",
      "Every request also checks response time < 2000 ms, except the OCR requests (< 15 s).",
    ].join("\n"),
    schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json",
  },
  event: [
    {
      listen: "test",
      script: {
        type: "text/javascript",
        exec: lines(() => {
          // Collection-level check, runs after every request.
          if (!pm.info.requestName.includes("(OCR)")) {
            pm.test("Response time < 2000 ms", () => pm.expect(pm.response.responseTime).to.be.below(2000))
          }
        }),
      },
    },
  ],
  variable: [
    "historyOrders", "orderId", "simpleTicketId", "escTicketId", "openTicketId", "highValueCsv", "hvTicketA", "hvCodeA",
    "hvTicketB", "hvCodeB", "ordersCsv", "countsBeforeDryRun", "batchId", "batchInvalid", "batchFirstRules",
    "docClean", "docWrong", "docTicketId", "remitCsv", "remitLines", "reconRunId", "reconPaid", "reconMatched",
  ].map((key) => ({ key, value: "" })),
  item: [setup, metrics, orders, lifecycle, makerChecker, negative, batches, ocr, recon, reports, regressions],
}

writeFileSync(join(here, "LastMileOpsDesk.postman_collection.json"), JSON.stringify(collection, null, 2) + "\n")
const count = collection.item.reduce((n, f) => n + f.item.length, 0)
console.log(`Wrote ${count} requests in ${collection.item.length} folders`)
for (const f of collection.item) console.log(`  ${f.name}: ${f.item.length}`)
