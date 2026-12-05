import { listDocuments } from "@/lib/queries"
import { database, handle } from "@/lib/server"

// GET /api/documents?status=Pending -> seller invoices for high-value COD orders
export const GET = handle(async (req: Request) => {
  const status = new URL(req.url).searchParams.get("status")
  const rows = listDocuments(await database()).filter((d) => !status || d.status === status)
    .map(({ ocr_json, ...d }) => ({ ...d, checked: !!ocr_json }))
  return Response.json({ total: rows.length, rows })
})
