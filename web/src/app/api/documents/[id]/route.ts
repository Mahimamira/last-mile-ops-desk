import type { DocRow } from "@/lib/documents"
import { database, handle } from "@/lib/server"

// GET /api/documents/DOC-0001 -> the invoice record, the order it belongs to and the last OCR result
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/documents/[id]">) => {
  const { id } = await ctx.params
  const db = await database()
  const doc = db.prepare("SELECT * FROM documents WHERE id = ?").get(id) as DocRow | undefined
  if (!doc) return Response.json({ error: `Document ${id} not found` }, { status: 404 })
  const order = db.prepare("SELECT order_id, customer_name, amount, payment_mode, status, city FROM orders WHERE order_id = ?").get(doc.order_id)
  const { ocr_json, ...rest } = doc
  return Response.json({ document: rest, order, ocr: ocr_json ? JSON.parse(ocr_json) : null, image_url: `/api/documents/${id}/image` })
})
