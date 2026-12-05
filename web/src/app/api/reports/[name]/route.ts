import { courierScorecard, openTicketsReport } from "@/lib/metrics"
import { auditLog } from "@/lib/queries"
import { csvResponse, database, handle } from "@/lib/server"
import { toCsv, ymd } from "@/lib/util"

const IST = 5.5 * 3600_000

// GET /api/reports/open-tickets.csv | couriers.csv | audit.csv   (add ?format=json for JSON)
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/reports/[name]">) => {
  const { name } = await ctx.params
  const db = await database()
  const now = new Date()
  const day = ymd(now.getTime() + IST)
  const base = name.replace(/\.csv$/, "")
  const rows: Record<string, unknown>[] | null =
    base === "open-tickets" ? openTicketsReport(db, now)
    : base === "couriers" ? courierScorecard(db, now)
    : base === "audit" ? auditLog(db, { limit: 1000 })
    : null
  if (!rows) return Response.json({ error: "Unknown report. Use open-tickets.csv, couriers.csv or audit.csv" }, { status: 404 })
  if (new URL(req.url).searchParams.get("format") === "json") return Response.json({ rows })
  return csvResponse(toCsv(rows), `${base}_${day}.csv`)
})
