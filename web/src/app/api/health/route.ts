import { database, handle } from "@/lib/server"

// GET /api/health -> is the API up, and how much data is loaded
export const GET = handle(async () => {
  const db = await database()
  const n = (t: string) => (db.prepare(`SELECT COUNT(*) n FROM ${t}`).get() as { n: number }).n
  const seeded = db.prepare("SELECT value FROM meta WHERE key = 'seeded_at'").get() as { value: string } | undefined
  return Response.json({
    ok: true, now: new Date().toISOString(), seeded_at: seeded?.value ?? null,
    counts: { orders: n("orders"), tickets: n("tickets"), documents: n("documents"), batches: n("batches"), recon_runs: n("recon_runs"), history_orders: n("history_orders") },
  
}, { status: 500 })
}
)