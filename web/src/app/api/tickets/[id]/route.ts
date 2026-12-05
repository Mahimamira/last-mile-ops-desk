import { z } from "zod"
import { ticketDetail } from "@/lib/queries"
import { actor, database, handle } from "@/lib/server"
import { applyAction } from "@/lib/tickets"

// GET /api/tickets/TKT-1001 -> ticket, its order, the original bad row (if any) and full history
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/tickets/[id]">) => {
  const { id } = await ctx.params
  const detail = ticketDetail(await database(), id)
  if (!detail) return Response.json({ error: `Ticket ${id} not found` }, { status: 404 })
  return Response.json(detail)
})

const note = z.string().trim().max(500)
const ActionBody = z.discriminatedUnion("action", [
  z.object({ action: z.literal("assign"), owner: z.string().trim().min(1).max(40) }),
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("resolve"), resolution_code: z.string().min(1).max(60), note }),
  z.object({ action: z.literal("escalate"), note }),
  z.object({ action: z.literal("approve"), note: note.optional() }),
  z.object({ action: z.literal("reject"), note }),
])

// PATCH /api/tickets/TKT-1001  {"action":"resolve","resolution_code":"Courier escalated","note":"..."}
// Acting user comes from the role cookie or the x-actor-role / x-actor-name headers.
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/tickets/[id]">) => {
  const { id } = await ctx.params
  const body = ActionBody.parse(await req.json().catch(() => ({})))
  const db = await database()
  const who = await actor()
  db.exec("BEGIN")
  try {
    const ticket = applyAction(db, id, body, who.name, who.role, new Date())
    db.exec("COMMIT")
    return Response.json({ ticket, acted_as: who })
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
})
