import { listTickets, params, ticketFilter } from "@/lib/queries"
import { database, handle } from "@/lib/server"

// GET /api/tickets?type=SLA&status=open&owner=Mahima%20R&priority=P1&q=ORD-5
export const GET = handle(async (req: Request) => {
  const rows = listTickets(await database(), ticketFilter.parse(params(req.url)))
  return Response.json({ total: rows.length, rows })
})
