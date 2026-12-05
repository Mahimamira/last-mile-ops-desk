import { listOrders, orderFilter, params } from "@/lib/queries"
import { database, handle } from "@/lib/server"

// GET /api/orders?status=In%20transit&courier=BlueDart&q=Chennai&late=1&limit=50&offset=0
export const GET = handle(async (req: Request) => {
  const db = await database()
  return Response.json(listOrders(db, orderFilter.parse(params(req.url))))
})
