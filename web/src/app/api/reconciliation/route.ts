import { listReconRuns } from "@/lib/queries"
import { reconcile } from "@/lib/recon"
import { actor, database, handle, readCsvBody } from "@/lib/server"

// GET /api/reconciliation -> past COD remittance files and their totals
export const GET = handle(async () => Response.json({ rows: listReconRuns(await database()) }))

// POST /api/reconciliation  (CSV: remittance_date, courier, awb, cod_amount, utr)
// Matches each line to a delivered COD order by AWB and raises RECON tickets for every gap.
export const POST = handle(async (req: Request) => {
  const { text, filename } = await readCsvBody(req)
  const db = await database()
  const who = await actor()
  db.exec("BEGIN")
  try {
    const res = reconcile(db, text, { filename, actor: who.name, now: new Date() })
    db.exec("COMMIT")
    return Response.json(res, { status: 201 })
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
})
