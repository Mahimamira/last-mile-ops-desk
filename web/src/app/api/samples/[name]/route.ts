import { sampleRemittanceCsv } from "@/lib/recon"
import { sampleBatchCsv } from "@/lib/seed"
import { csvResponse, database, handle } from "@/lib/server"
import { ymd } from "@/lib/util"

const IST = 5.5 * 3600_000

// GET /api/samples/orders-batch.csv -> today's seller file: 40 messy-but-valid rows + 1 bad row per rule
// GET /api/samples/remittance.csv   -> today's courier COD remittance file, with a few deliberate gaps
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/samples/[name]">) => {
  const { name } = await ctx.params
  const db = await database()
  const now = new Date()
  const day = ymd(now.getTime() + IST)
  if (name === "orders-batch.csv") return csvResponse(sampleBatchCsv(db, now), `kaveri_orders_${day}.csv`)
  if (name === "remittance.csv") return csvResponse(sampleRemittanceCsv(db, now), `cod_remittance_${day}.csv`)
  return Response.json({ error: "Unknown sample. Use orders-batch.csv or remittance.csv" }, { status: 404 })
})
