// Daily order batch validation. Pure function: no database, so it is unit-tested directly.
//
// Each row is first NORMALISED (fixes that are safe to make automatically, e.g. "Bombay" ->
// "Mumbai", "14/11/2025" -> "2025-11-14", "₹1,299.00" -> 1299) and then CHECKED against the
// rules below. A row with any error is held back and becomes a VALIDATION ticket.

import {
  CATEGORIES, CITIES, CITY_ALIASES, COURIERS, PAYMENT_ALIASES, PAYMENTS, RULES,
  type Category, type City, type Courier, type Payment,
} from "./reference"
import { DAY, csvToObjects, parseFlexibleDate, parseMoney, round2 } from "./util"

export const BATCH_COLUMNS = [
  "order_id", "order_date", "customer_name", "city", "pincode", "category",
  "quantity", "unit_price", "discount_pct", "payment_mode", "courier",
] as const

export const RULE_BOOK = [
  { code: "R01", name: "Required field missing", why: "Courier cannot pick up an order without ID, customer, city or category." },
  { code: "R02", name: "Duplicate order ID", why: "Same order shipped twice = double cost and a confused customer." },
  { code: "R03", name: "Invalid date", why: "Date is not a real calendar date in any accepted format." },
  { code: "R04", name: "Order date in the future", why: "Usually a typo in day/month; SLA clock would be wrong." },
  { code: "R05", name: "Order older than 30 days", why: "Stale row re-sent by mistake; would breach SLA on arrival." },
  { code: "R06", name: "Invalid quantity", why: "Quantity must be a whole number from 1 to 20." },
  { code: "R07", name: "Invalid price", why: "Price must be a number above zero after removing ₹ and commas." },
  { code: "R08", name: "City not serviceable", why: "City is not in the courier network (after fixing spellings)." },
  { code: "R09", name: "Pincode mismatch", why: "Pincode must be 6 digits and belong to the city." },
  { code: "R10", name: "Unknown courier", why: "Courier is not one of the five contracted partners." },
  { code: "R11", name: "Unknown payment mode", why: "Payment label cannot be mapped to UPI, Card, COD, Net Banking or Wallet." },
  { code: "R12", name: "COD above limit", why: `Cash on delivery is not allowed above ₹${RULES.codLimit.toLocaleString("en-IN")}.` },
] as const
export type RuleCode = (typeof RULE_BOOK)[number]["code"]

export type RowError = { code: RuleCode; field: string; message: string }
export type RowFix = { field: string; from: string; to: string }

export type CleanOrder = {
  order_id: string; order_date: string; customer_name: string; city: City; pincode: string
  category: Category; quantity: number; unit_price: number; discount_pct: number
  payment_mode: Payment; courier: Courier; amount: number
}

export type RowResult = {
  row: number // 1-based data row number (header excluded), as a person counts in Excel minus the header
  raw: Record<string, string>
  errors: RowError[]
  fixes: RowFix[]
  order: CleanOrder | null // set only when errors is empty
}

export type BatchReport = {
  rows: RowResult[]
  total: number
  valid: number
  invalid: number
  autoFixed: number // valid or not, rows where at least one value was normalised
  byRule: Record<string, number>
  missingColumns: string[]
}

// "Today" is the seller's calendar day in India (IST, UTC+5:30), not the server's UTC day.
// Using UTC wrongly flagged every row as R04 "future" between 00:00 and 05:30 IST (QA-BUG-07).
const IST_OFFSET = 5.5 * 60 * 60 * 1000
const MS_TODAY = (now: Date) => {
  const ist = new Date(now.getTime() + IST_OFFSET)
  return Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate())
}

export function validateBatch(
  csvText: string,
  ctx: { now: Date; existingOrderIds: Set<string> },
): BatchReport {
  const objects = csvToObjects(csvText)
  const header = objects[0] ? Object.keys(objects[0]) : []
  const missingColumns = BATCH_COLUMNS.filter((c) => !header.includes(c))
  const seen = new Map<string, number>()
  const rows: RowResult[] = objects.map((raw, i) => validateRow(raw, i + 1, ctx, seen))

  const byRule: Record<string, number> = {}
  for (const r of rows) for (const e of r.errors) byRule[e.code] = (byRule[e.code] ?? 0) + 1
  const valid = rows.filter((r) => r.errors.length === 0).length
  return {
    rows, total: rows.length, valid, invalid: rows.length - valid,
    autoFixed: rows.filter((r) => r.fixes.length > 0).length, byRule, missingColumns,
  }
}

function validateRow(
  raw: Record<string, string>,
  rowNo: number,
  ctx: { now: Date; existingOrderIds: Set<string> },
  seen: Map<string, number>,
): RowResult {
  const errors: RowError[] = []
  const fixes: RowFix[] = []
  const v = (k: string) => (raw[k] ?? "").trim()
  const err = (code: RuleCode, field: string, message: string) => errors.push({ code, field, message })

  // R01 required fields
  for (const f of ["order_id", "customer_name", "city", "category"]) {
    if (!v(f)) err("R01", f, `${f} is empty`)
  }

  // R02 duplicates: inside this file, or already in the system
  const id = v("order_id").toUpperCase()
  if (id) {
    if (seen.has(id)) err("R02", "order_id", `${id} also appears on row ${seen.get(id)} of this file`)
    else if (ctx.existingOrderIds.has(id)) err("R02", "order_id", `${id} already exists in the system`)
    else seen.set(id, rowNo)
  }

  // R03-R05 date
  let orderDate = ""
  const d = parseFlexibleDate(v("order_date"))
  if (!v("order_date")) err("R01", "order_date", "order_date is empty")
  else if (!d) err("R03", "order_date", `"${v("order_date")}" is not a valid date`)
  else {
    orderDate = d.date
    if (d.format !== "yyyy-mm-dd") fixes.push({ field: "order_date", from: v("order_date"), to: d.date })
    const t = Date.parse(d.date + "T00:00:00Z")
    const today = MS_TODAY(ctx.now)
    if (t > today) err("R04", "order_date", `${d.date} is after today`)
    else if (today - t > RULES.staleDays * DAY) err("R05", "order_date", `${d.date} is more than ${RULES.staleDays} days old`)
  }

  // R06 quantity
  const qtyText = v("quantity")
  const qty = Number(qtyText)
  if (!/^\d+$/.test(qtyText) || qty < 1 || qty > RULES.maxQty) err("R06", "quantity", `"${qtyText}" is not a whole number from 1 to ${RULES.maxQty}`)

  // R07 price
  const price = parseMoney(v("unit_price"))
  if (price === null || price <= 0) err("R07", "unit_price", `"${v("unit_price")}" is not a valid price`)
  else if (String(price) !== v("unit_price")) fixes.push({ field: "unit_price", from: v("unit_price"), to: String(price) })

  const discText = v("discount_pct") || "0"
  const disc = Number(discText)
  if (Number.isNaN(disc) || disc < 0 || disc > 90) err("R07", "discount_pct", `"${discText}" is not a discount from 0 to 90`)

  // R08 city (fix known spellings first)
  let city: City | null = null
  if (v("city")) {
    const key = v("city").toLowerCase().replace(/\s+/g, " ")
    city = CITY_ALIASES[key] ?? null
    if (!city) err("R08", "city", `"${v("city")}" is not a serviceable city`)
    else if (city !== v("city")) fixes.push({ field: "city", from: v("city"), to: city })
  }

  // R09 pincode
  const pin = v("pincode")
  if (!/^\d{6}$/.test(pin)) err("R09", "pincode", `"${pin}" is not a 6-digit pincode`)
  else if (city && !pin.startsWith(CITIES[city].pin)) err("R09", "pincode", `${pin} is not a ${city} pincode (starts ${CITIES[city].pin})`)

  // category (R01 already covers empty)
  const category = (Object.keys(CATEGORIES) as Category[]).find((c) => c.toLowerCase() === v("category").toLowerCase()) ?? null
  if (v("category") && !category) err("R01", "category", `"${v("category")}" is not a known category`)

  // R10 courier
  const courier = (Object.keys(COURIERS) as Courier[]).find((c) => c.toLowerCase() === v("courier").toLowerCase()) ?? null
  if (!courier) err("R10", "courier", `"${v("courier")}" is not a contracted courier`)

  // R11 payment
  const payKey = v("payment_mode").toLowerCase()
  const payment: Payment | null = (Object.keys(PAYMENTS) as Payment[]).find((p) => p.toLowerCase() === payKey) ?? PAYMENT_ALIASES[payKey] ?? null
  if (!payment) err("R11", "payment_mode", `"${v("payment_mode")}" is not a known payment mode`)
  else if (payment !== v("payment_mode")) fixes.push({ field: "payment_mode", from: v("payment_mode"), to: payment })

  // R12 COD limit
  const amount = price !== null && !errors.some((e) => e.code === "R06") ? round2(price * qty * (1 - (disc || 0) / 100)) : 0
  if (payment === "COD" && amount > RULES.codLimit) err("R12", "payment_mode", `COD amount ₹${amount.toLocaleString("en-IN")} is above ₹${RULES.codLimit.toLocaleString("en-IN")}`)

  const order: CleanOrder | null = errors.length === 0
    ? {
        order_id: id, order_date: orderDate, customer_name: v("customer_name"), city: city!, pincode: pin,
        category: category!, quantity: qty, unit_price: price!, discount_pct: disc || 0,
        payment_mode: payment!, courier: courier!, amount,
      }
    : null
  return { row: rowNo, raw, errors, fixes, order }
}
