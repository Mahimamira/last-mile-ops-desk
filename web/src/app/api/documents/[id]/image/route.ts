import type { DocRow } from "@/lib/documents"
import { invoiceResponse } from "@/lib/invoice-image"
import { database, handle } from "@/lib/server"

// GET /api/documents/DOC-0001/image -> the seller's invoice as a PNG (what the OCR step reads)
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/documents/[id]/image">) => {
  const { id } = await ctx.params
  const doc = (await database()).prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocRow | undefined
  if (!doc) return Response.json({ error: `Document ${id} not found` }, { status: 404 })
  return invoiceResponse(doc)
})
