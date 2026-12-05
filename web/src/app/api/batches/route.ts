import { ingestBatch } from "@/lib/batches"
import { listBatches } from "@/lib/queries"
import { actor, database, handle, readCsvBody } from "@/lib/server"

// GET /api/batches -> every seller file uploaded so far
export const GET = handle(async () => Response.json({ rows: listBatches(await database()) }))

// POST /api/batches            -> dry run: validate only, nothing is saved
// POST /api/batches?commit=1   -> save good rows as orders, raise one VALIDATION ticket per bad row
// Body: multipart form field "file", or the raw CSV text (header x-filename optional).
export const POST = handle(async (req: Request) => {
  const commit = ["1", "true"].includes(new URL(req.url).searchParams.get("commit") ?? "")
  const { text, filename } = await readCsvBody(req)
  const db = await database()
  const who = await actor()
  db.exec("BEGIN")
  try {
    const res = ingestBatch(db, text, { filename, actor: who.name, now: new Date(), commit })
    db.exec("COMMIT")
    return Response.json({ committed: commit, ...res }, { status: commit ? 201 : 200 })
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
})
