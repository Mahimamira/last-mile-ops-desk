// Unit tests for the batch validator: one test per rule, plus the auto-fixes.
import { describe, expect, it } from "vitest"
import { validateBatch } from "../src/lib/validation"
import { parseCsv, parseFlexibleDate, parseMoney } from "../src/lib/util"

const NOW = new Date("2026-12-05T06:00:00Z")
const HEADER = "order_id,order_date,customer_name,city,pincode,category,quantity,unit_price,discount_pct,payment_mode,courier"
const GOOD = "ORD-7120501,2026-12-04,Priya Iyer,Chennai,600041,Fashion,2,799,10,UPI,Delhivery"

function run(rows: string[], existing: string[] = []) {
  return validateBatch([HEADER, ...rows].join("\n"), { now: NOW, existingOrderIds: new Set(existing) })
}
const codes = (rows: string[], existing: string[] = []) => run(rows, existing).rows[0].errors.map((e) => e.code)
const replace = (field: number, value: string) => GOOD.split(",").map((v, i) => (i === field ? value : v)).join(",")

describe("happy path", () => {
  it("accepts a clean row and computes the net amount", () => {
    const r = run([GOOD])
    expect(r.valid).toBe(1)
    expect(r.rows[0].order?.amount).toBe(1438.2) // 799 x 2 x 0.9
  })
  it("reports missing columns", () => {
    const r = validateBatch("order_id,city\nX,Chennai", { now: NOW, existingOrderIds: new Set() })
    expect(r.missingColumns).toContain("courier")
  })
})

describe("auto-fixes (normalised, not rejected)", () => {
  it("fixes city spellings", () => {
    const r = run([replace(3, "Madras")])
    expect(r.valid).toBe(1)
    expect(r.rows[0].fixes).toEqual([{ field: "city", from: "Madras", to: "Chennai" }])
  })
  it("fixes the three date formats", () => {
    expect(run([replace(1, "04/12/2026")]).rows[0].order?.order_date).toBe("2026-12-04")
    expect(run([replace(1, "04-Dec-2026")]).rows[0].order?.order_date).toBe("2026-12-04")
  })
  it("fixes price text and payment labels", () => {
    const row = run(['ORD-1,2026-12-04,Priya Iyer,Chennai,600041,Fashion,1,"₹1,299.00",0,Cash on Delivery,BlueDart']).rows[0]
    expect(row.errors).toEqual([])
    expect(row.order?.unit_price).toBe(1299)
    expect(row.order?.payment_mode).toBe("COD")
  })
})

describe("rules", () => {
  it("R01 required field missing", () => expect(codes([replace(2, "")])).toContain("R01"))
  it("R02 duplicate inside the file", () => {
    const r = run([GOOD, GOOD])
    expect(r.rows[1].errors.map((e) => e.code)).toContain("R02")
    expect(r.valid).toBe(1)
  })
  it("R02 duplicate of an order already in the system", () => expect(codes([GOOD], ["ORD-7120501"])).toContain("R02"))
  it("R03 impossible date", () => expect(codes([replace(1, "31/02/2026")])).toContain("R03"))
  it("R04 future date", () => expect(codes([replace(1, "2026-12-09")])).toContain("R04"))
  it("R05 stale date", () => expect(codes([replace(1, "2026-10-01")])).toContain("R05"))
  it("R04 uses the IST day: today's date is not 'future' at 03:30 IST (QA-BUG-07)", () => {
    const earlyMorning = new Date("2026-12-04T22:00:00Z") // 5 Dec, 03:30 IST
    const row = replace(1, "2026-12-05")
    const r = validateBatch([HEADER, row].join("\n"), { now: earlyMorning, existingOrderIds: new Set() })
    expect(r.rows[0].errors.map((e) => e.code)).not.toContain("R04")
    const tomorrow = validateBatch([HEADER, replace(1, "2026-12-06")].join("\n"), { now: earlyMorning, existingOrderIds: new Set() })
    expect(tomorrow.rows[0].errors.map((e) => e.code)).toContain("R04")
  })
  it("R06 quantity zero, decimal or too large", () => {
    expect(codes([replace(6, "0")])).toContain("R06")
    expect(codes([replace(6, "1.5")])).toContain("R06")
    expect(codes([replace(6, "21")])).toContain("R06")
  })
  it("R07 price not a number", () => expect(codes([replace(7, "TBD")])).toContain("R07"))
  it("R08 city not serviceable", () => expect(codes([replace(3, "Shimla")])).toContain("R08"))
  it("R09 pincode of another city", () => expect(codes([replace(4, "560034")])).toContain("R09"))
  it("R09 pincode not 6 digits", () => expect(codes([replace(4, "60004")])).toContain("R09"))
  it("R10 unknown courier", () => expect(codes([replace(10, "Shadowfax")])).toContain("R10"))
  it("R11 unknown payment mode", () => expect(codes([replace(9, "EMI")])).toContain("R11"))
  it("R12 COD above the limit", () => {
    expect(codes(["ORD-2,2026-12-04,A B,Chennai,600041,Electronics,4,15499,0,COD,BlueDart"])).toContain("R12")
    expect(codes(["ORD-3,2026-12-04,A B,Chennai,600041,Electronics,4,15499,0,UPI,BlueDart"])).toEqual([]) // prepaid is fine
  })
  it("collects every error on a row, not just the first", () => {
    expect(codes(["ORD-4,2026-12-04,A B,Shimla,12,Fashion,0,TBD,0,EMI,Shadowfax"]).sort()).toEqual(["R06", "R07", "R08", "R09", "R10", "R11"])
  })
})

describe("helpers", () => {
  it("parses quoted CSV with commas and quotes", () => {
    expect(parseCsv('a,b\n"x, y","say ""hi"""\n')).toEqual([["a", "b"], ["x, y", 'say "hi"']])
  })
  it("rejects impossible calendar dates", () => {
    expect(parseFlexibleDate("2026-02-29")).toBeNull()
    expect(parseFlexibleDate("2028-02-29")?.date).toBe("2028-02-29")
  })
  it("reads money in Indian formats", () => {
    expect(parseMoney("₹1,29,999.50")).toBe(129999.5)
    expect(parseMoney("Rs. 500")).toBe(500)
    expect(parseMoney("five hundred")).toBeNull()
  })
})
