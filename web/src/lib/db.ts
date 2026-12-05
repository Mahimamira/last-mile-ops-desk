// SQLite through Node's built-in driver (node:sqlite): no native module to compile.
// One connection per server process. The demo database is created and seeded on first use.

import "server-only"
import { DatabaseSync } from "node:sqlite"
import fs from "node:fs"
import path from "node:path"
// Circular import is safe: seed only calls db helpers inside functions, never at load time.
import { seedAll } from "./seed"

const DB_PATH =
  process.env.OPS_DB_PATH ??
  (process.env.VERCEL ? "/tmp/ops-desk.db" : path.join(process.cwd(), "data", "ops-desk.db"))

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS orders (
  order_id      TEXT PRIMARY KEY,
  order_date    TEXT NOT NULL,          -- ISO timestamp the order was placed
  customer_name TEXT NOT NULL,
  city          TEXT NOT NULL,
  region        TEXT NOT NULL,
  city_tier     INTEGER NOT NULL,
  pincode       TEXT NOT NULL,
  category      TEXT NOT NULL,
  quantity      INTEGER NOT NULL CHECK (quantity > 0),
  unit_price    REAL NOT NULL CHECK (unit_price > 0),
  discount_pct  REAL NOT NULL DEFAULT 0,
  amount        REAL NOT NULL,          -- net amount the customer pays
  payment_mode  TEXT NOT NULL,
  courier       TEXT NOT NULL,
  awb           TEXT UNIQUE,            -- courier tracking number
  status        TEXT NOT NULL,          -- Placed, Packed, In transit, Out for delivery, Delivered, Returned, Cancelled
  shipped_at    TEXT,
  promised_at   TEXT NOT NULL,          -- order_date + SLA days
  expected_at   TEXT,                   -- courier's expected delivery
  delivered_at  TEXT,
  source        TEXT NOT NULL,          -- 'seed' or the batch ID it came from
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ix_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS ix_orders_date ON orders(order_date);

CREATE TABLE IF NOT EXISTS tickets (
  id              TEXT PRIMARY KEY,     -- TKT-1001
  type            TEXT NOT NULL,        -- VALIDATION, SLA, DOCUMENT, RECON
  rule_code       TEXT NOT NULL,        -- R01..R12, SLA_RISK, SLA_BREACH, DOC_MISMATCH, RECON_SHORT, ...
  order_id        TEXT,
  ref_id          TEXT,                 -- batch, document or reconciliation run that raised it
  row_no          INTEGER,
  title           TEXT NOT NULL,
  detail          TEXT NOT NULL,
  raw_json        TEXT,
  priority        TEXT NOT NULL,        -- P1, P2, P3
  status          TEXT NOT NULL,        -- Open, In progress, Pending approval, Resolved, Escalated
  owner           TEXT,
  amount          REAL NOT NULL DEFAULT 0,
  needs_approval  INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL,
  due_at          TEXT NOT NULL,
  started_at      TEXT,
  resolved_at     TEXT,
  resolution_code TEXT,
  resolution_note TEXT,
  submitted_by    TEXT,
  approved_by     TEXT
);
CREATE INDEX IF NOT EXISTS ix_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS ix_tickets_order ON tickets(order_id);

CREATE TABLE IF NOT EXISTS batches (
  id TEXT PRIMARY KEY, filename TEXT NOT NULL, uploaded_at TEXT NOT NULL, uploaded_by TEXT NOT NULL,
  total INTEGER NOT NULL, valid INTEGER NOT NULL, invalid INTEGER NOT NULL, auto_fixed INTEGER NOT NULL,
  by_rule TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL, invoice_no TEXT NOT NULL,
  billed_order_ref TEXT NOT NULL, billed_name TEXT NOT NULL, billed_amount REAL NOT NULL,  -- what the seller printed
  status TEXT NOT NULL,             -- Pending, Verified, Mismatch
  ocr_json TEXT, uploaded_at TEXT NOT NULL, checked_at TEXT, checked_by TEXT
);

CREATE TABLE IF NOT EXISTS recon_runs (
  id TEXT PRIMARY KEY, filename TEXT NOT NULL, uploaded_at TEXT NOT NULL, uploaded_by TEXT NOT NULL,
  lines INTEGER NOT NULL, matched INTEGER NOT NULL, short_paid INTEGER NOT NULL, excess_paid INTEGER NOT NULL,
  not_remitted INTEGER NOT NULL, unknown INTEGER NOT NULL, expected_total REAL NOT NULL, remitted_total REAL NOT NULL
);
CREATE TABLE IF NOT EXISTS recon_lines (
  run_id TEXT NOT NULL, awb TEXT, order_id TEXT, courier TEXT, expected REAL, remitted REAL, status TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
  entity TEXT NOT NULL, entity_id TEXT NOT NULL, detail TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS history_orders (
  order_id TEXT PRIMARY KEY, order_date TEXT, ship_date TEXT, delivery_date TEXT, customer_id TEXT,
  city TEXT, region TEXT, category TEXT, quantity INTEGER, unit_price REAL, discount_pct REAL,
  payment_mode TEXT, courier TEXT, order_status TEXT, return_reason TEXT, customer_rating REAL,
  order_month TEXT, gross_amount REAL, net_revenue REAL, city_tier INTEGER, sla_days INTEGER,
  days_to_ship REAL, days_to_deliver REAL, sla_breached INTEGER, is_returned INTEGER, festive_season INTEGER
);
`

const TABLES = ["meta", "orders", "tickets", "batches", "documents", "recon_runs", "recon_lines", "audit_log", "history_orders"]

type G = typeof globalThis & { __opsDb?: DatabaseSync }
const g = globalThis as G

function open(): DatabaseSync {
  if (g.__opsDb) return g.__opsDb
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true })
  const db = new DatabaseSync(DB_PATH)
  db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;")
  db.exec(SCHEMA)
  g.__opsDb = db
  return db
}

export function getDb(): DatabaseSync {
  const db = open()
  const seeded = db.prepare("SELECT value FROM meta WHERE key = 'seeded_at'").get() as { value?: string } | undefined
  if (!seeded?.value) seedAll(db, new Date())
  return db
}

/** Drop everything and seed again relative to `now`. Used by POST /api/system/reset and the tests. */
export function resetDb(now = new Date()) {
  const db = open()
  db.exec("BEGIN")
  for (const t of TABLES) db.exec(`DROP TABLE IF EXISTS ${t}`)
  db.exec("COMMIT")
  db.exec(SCHEMA)
  seedAll(db, now)
}

/** Run fn inside a transaction; roll back on any error. */
export function tx<T>(fn: () => T): T {
  const db = getDb()
  db.exec("BEGIN")
  try {
    const out = fn()
    db.exec("COMMIT")
    return out
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
}

export function audit(db: DatabaseSync, at: string, actor: string, action: string, entity: string, entityId: string, detail = "") {
  db.prepare("INSERT INTO audit_log (at, actor, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?, ?)")
    .run(at, actor, action, entity, entityId, detail)
}

/** Next sequential ID for a prefix, e.g. nextId(db, 'TKT', 1001) -> 'TKT-1001', 'TKT-1002', ... */
export function nextId(db: DatabaseSync, prefix: string, start: number, width = 4): string {
  const key = `seq_${prefix}`
  const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value?: string } | undefined
  const n = row?.value ? Number(row.value) + 1 : start
  db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, String(n))
  return `${prefix}-${String(n).padStart(width, "0")}`
}

export type Row = Record<string, unknown>
export const all = <T = Row>(sql: string, ...params: (string | number | null)[]) =>
  getDb().prepare(sql).all(...params) as T[]
export const one = <T = Row>(sql: string, ...params: (string | number | null)[]) =>
  getDb().prepare(sql).get(...params) as T | undefined
