// Small pure helpers: seeded random numbers, CSV, dates, money. Safe on server and client.

/** Mulberry32: tiny seeded RNG so every demo reset produces the same queue. */
export function rng(seed: number) {
  let a = seed >>> 0
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  return {
    next,
    int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: <T>(arr: readonly T[]) => arr[Math.floor(next() * arr.length)],
    weighted: <K extends string>(w: Record<K, number> | { [k in K]: { share: number } }) => {
      const entries = Object.entries(w).map(([k, v]) => [k, typeof v === "number" ? v : (v as { share: number }).share] as const)
      const total = entries.reduce((s, [, v]) => s + v, 0)
      let r = next() * total
      for (const [k, v] of entries) {
        if ((r -= v) < 0) return k as K
      }
      return entries[entries.length - 1][0] as K
    },
    chance: (p: number) => next() < p,
  }
}
export type Rng = ReturnType<typeof rng>

// ---------------------------------------------------------------- CSV
/** RFC 4180 CSV parser: quoted fields, escaped quotes, commas and newlines inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ""
  let q = false
  const s = text.replace(/^﻿/, "")
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (q) {
      if (c === '"' && s[i + 1] === '"') { field += '"'; i++ }
      else if (c === '"') q = false
      else field += c
    } else if (c === '"') q = true
    else if (c === ",") { row.push(field); field = "" }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++
      row.push(field); rows.push(row); row = []; field = ""
    } else field += c
  }
  if (field !== "" || row.length) { row.push(field); rows.push(row) }
  return rows.filter((r) => r.some((x) => x.trim() !== ""))
}

/** Parse CSV text into objects keyed by the (trimmed, lower-cased) header row. */
export function csvToObjects(text: string): Record<string, string>[] {
  const [head, ...rest] = parseCsv(text)
  if (!head) return []
  const keys = head.map((h) => h.trim().toLowerCase())
  return rest.map((r) => Object.fromEntries(keys.map((k, i) => [k, (r[i] ?? "").trim()])))
}

export function toCsv(rows: Record<string, unknown>[], columns?: string[]): string {
  const cols = columns ?? (rows[0] ? Object.keys(rows[0]) : [])
  const esc = (v: unknown) => {
    const t = v === null || v === undefined ? "" : String(v)
    return /[",\n\r]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t
  }
  return [cols.join(","), ...rows.map((r) => cols.map((c) => esc(r[c])).join(","))].join("\n") + "\n"
}

// ---------------------------------------------------------------- dates
export const HOUR = 3600_000
export const DAY = 24 * HOUR
export const iso = (d: Date | number) => new Date(d).toISOString()
export const ymd = (d: Date | number) => new Date(d).toISOString().slice(0, 10)

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

/**
 * Parse the three date formats found in seller exports: 2025-11-14, 14/11/2025, 14-Nov-2025.
 * Returns ISO yyyy-mm-dd, or null if the text is not a real calendar date.
 */
export function parseFlexibleDate(text: string): { date: string; format: string } | null {
  const t = text.trim()
  let y: number, m: number, d: number, format: string
  let mt: RegExpMatchArray | null
  if ((mt = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) { y = +mt[1]; m = +mt[2]; d = +mt[3]; format = "yyyy-mm-dd" }
  else if ((mt = t.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) { d = +mt[1]; m = +mt[2]; y = +mt[3]; format = "dd/mm/yyyy" }
  else if ((mt = t.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/))) {
    d = +mt[1]; m = MONTHS.indexOf(mt[2].toLowerCase()) + 1; y = +mt[3]; format = "dd-Mon-yyyy"
    if (m === 0) return null
  } else return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null
  return { date: ymd(dt), format }
}

/** "Rs. 1,299.00", "₹1,299", "1299" -> 1299. Returns null if it is not a number. */
export function parseMoney(text: string): number | null {
  const t = text.replace(/₹|rs\.?|inr/gi, "").replace(/,/g, "").trim()
  if (!/^-?\d+(\.\d+)?$/.test(t)) return null
  return Number(t)
}

export const inr = (n: number) =>
  "₹" + Math.round(n).toLocaleString("en-IN")

export const round2 = (n: number) => Math.round(n * 100) / 100
