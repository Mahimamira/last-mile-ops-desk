import { insights, overview } from "@/lib/metrics"
import { database, handle } from "@/lib/server"

// GET /api/metrics            -> live KPIs, 14-day trend, courier scorecard, team TAT, what needs attention
// GET /api/metrics?view=2025  -> findings from the 2025 order history
export const GET = handle(async (req: Request) => {
  const db = await database()
  if (new URL(req.url).searchParams.get("view") === "2025") return Response.json(insights(db))
  return Response.json(overview(db, new Date()))
})
