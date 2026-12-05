import { listReconRuns, reconLines } from "@/lib/queries"
import { database, handle } from "@/lib/server"

// GET /api/reconciliation/RECON-0001 -> every line of one remittance file with its match status
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/reconciliation/[id]">) => {
  const { id } = await ctx.params
  const db = await database()
  const run = listReconRuns(db).find((r) => r.id === id)
  if (!run) return Response.json({ error: `Reconciliation run ${id} not found` }, { status: 404 })
  return Response.json({ run, lines: reconLines(db, id) })
})
