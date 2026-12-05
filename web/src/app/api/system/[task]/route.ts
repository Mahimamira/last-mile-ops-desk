import { resetDb } from "@/lib/db"
import { auditLog } from "@/lib/queries"
import { database, handle } from "@/lib/server"
import { runSlaWatch } from "@/lib/tickets"

// POST /api/system/sla-watch -> run the SLA watch now (it also runs on every page load of the queue)
// POST /api/system/reset     -> throw away all changes and generate fresh demo data for "now"
// GET  /api/system/audit?entity_id=TKT-1001&limit=50 -> the audit trail
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/system/[task]">) => {
  const { task } = await ctx.params
  const db = await database()
  if (task === "sla-watch") {
    db.exec("BEGIN")
    try {
      const res = runSlaWatch(db, new Date())
      db.exec("COMMIT")
      return Response.json(res)
    } catch (e) {
      db.exec("ROLLBACK")
      throw e
    }
  }
  if (task === "reset") {
    resetDb(new Date())
    return Response.json({ ok: true, reset_at: new Date().toISOString() })
  }
  return Response.json({ error: "Unknown task. Use sla-watch or reset" }, { status: 404 })
})

export const GET = handle(async (req: Request, ctx: RouteContext<"/api/system/[task]">) => {
  const { task } = await ctx.params
  if (task !== "audit") return Response.json({ error: "Use GET /api/system/audit" }, { status: 404 })
  const q = new URL(req.url).searchParams
  const limit = Math.min(1000, Math.max(1, Number(q.get("limit")) || 200))
  return Response.json({ rows: auditLog(await database(), { entity_id: q.get("entity_id") ?? undefined, actor: q.get("actor") ?? undefined, limit }) })
})
