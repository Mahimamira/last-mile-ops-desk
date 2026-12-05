// Display helpers that are safe in client and server components. All times are shown in IST.
const TZ = "Asia/Kolkata"

export const inr = (n: number | null | undefined, digits = 0) =>
  n === null || n === undefined ? "–"
    : `${n < 0 ? "−" : ""}₹${Math.abs(n).toLocaleString("en-IN", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`

export const num = (n: number | null | undefined) => (n === null || n === undefined ? "–" : n.toLocaleString("en-IN"))

export const pctText = (n: number | null | undefined, digits = 1) => (n === null || n === undefined ? "–" : `${n.toFixed(digits)}%`)

export const dateTime = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString("en-IN", { timeZone: TZ, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }) : "–"

export const dateOnly = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString("en-IN", { timeZone: TZ, day: "numeric", month: "short" }) : "–"

export const shortDay = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })

/** "3h 10m" / "2d 4h". Pass `now` from the server so client and server render the same text. */
export function duration(ms: number) {
  const m = Math.round(Math.abs(ms) / 60000)
  if (m < 60) return `${m}m`
  const h = Math.floor(m / 60)
  if (h < 48) return `${h}h ${m % 60}m`
  return `${Math.floor(h / 24)}d ${h % 24}h`
}

export function dueText(dueIso: string, nowIso: string) {
  const diff = Date.parse(dueIso) - Date.parse(nowIso)
  return diff < 0 ? `${duration(diff)} overdue` : `due in ${duration(diff)}`
}

export const ago = (iso: string, nowIso: string) => `${duration(Date.parse(nowIso) - Date.parse(iso))} ago`
