import { orderDetail } from "@/lib/queries"
import { database, handle } from "@/lib/server"

// GET /api/orders/ORD-500123 -> the order with its tickets, invoice and COD remittance lines
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/orders/[id]">) => {
  const { id } = await ctx.params
  const detail = orderDetail(await database(), id)
  if (!detail) return Response.json({ error: `Order ${id} not found` }, { status: 404 })
  return Response.json(detail)
})
