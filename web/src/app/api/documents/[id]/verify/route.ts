import { verifyDocument } from "@/lib/documents"
import { actor, database, handle } from "@/lib/server"

// POST /api/documents/DOC-0001/verify
// Runs OCR on the seller's invoice and compares order reference, customer name and amount with the order.
// Optional: send multipart field "image" (PNG/JPG, max 4 MB) to check a different scan instead.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/documents/[id]/verify">) => {
  const { id } = await ctx.params
  let image: Buffer | undefined
  if ((req.headers.get("content-type") ?? "").includes("multipart/form-data")) {
    const file = (await req.formData()).get("image")
    if (file instanceof File) {
      if (!/^image\/(png|jpe?g)$/.test(file.type)) return Response.json({ error: "image must be a PNG or JPG" }, { status: 415 })
      if (file.size > 4_000_000) return Response.json({ error: "image is larger than 4 MB" }, { status: 413 })
      image = Buffer.from(await file.arrayBuffer())
    }
  }
  const db = await database()
  const current = db.prepare("SELECT status FROM documents WHERE id = ?").get(id) as { status: string } | undefined
  if (current && current.status !== "Pending") return Response.json({ error: `Document ${id} was already checked (${current.status})` }, { status: 409 })
  const res = await verifyDocument(db, id, (await actor()).name, new Date(), image)
  if (res.status !== 200) return Response.json({ error: res.error }, { status: res.status })
  return Response.json(res.result)
})
