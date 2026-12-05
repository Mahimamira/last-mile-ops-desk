// Helpers shared by every page and API route that touches the database.
import "server-only"
import { cookies, headers } from "next/headers"
import { unstable_rethrow } from "next/navigation"
import { connection } from "next/server"
import { ZodError } from "zod"
import { getDb } from "./db"
import { AGENTS, CHECKER } from "./reference"
import { runSlaWatch, type Role } from "./tickets"

/**
 * The database, read at request time. With Cache Components on, Next.js would otherwise run a
 * synchronous SQLite query once at build time and serve the frozen result forever.
 */
export async function database() {
  await connection()
  return getDb()
}

/** Same as database(), but first runs the SLA watch so time-based tickets are current. Idempotent. */
export async function liveDatabase() {
  const db = await database()
  db.exec("BEGIN")
  try {
    runSlaWatch(db, new Date())
    db.exec("COMMIT")
  } catch (e) {
    db.exec("ROLLBACK")
    throw e
  }
  return db
}

/**
 * node:sqlite returns rows with a null prototype, which React refuses to pass from a server
 * component to a client component. Copy them into ordinary objects first.
 */
export const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value))

export const ROLE_COOKIE = "opsdesk_role"

/**
 * Who is acting. The UI sets a cookie from the role switcher; API clients (Postman, Selenium) can
 * send headers instead:  x-actor-role: agent | checker   and optionally   x-actor-name: Priya K
 * There is no login: this is a demo, and the point is to show the maker-checker rule, not auth.
 */
export async function actor(): Promise<{ name: string; role: Role }> {
  const h = await headers()
  const c = await cookies()
  const role = (h.get("x-actor-role") ?? c.get(ROLE_COOKIE)?.value) === "checker" ? "checker" : "agent"
  if (role === "checker") return { name: CHECKER, role }
  const asked = h.get("x-actor-name")
  return { name: asked && (AGENTS as readonly string[]).includes(asked) ? asked : "Mahima R", role }
}

/** Wrap a route handler: known errors become clean JSON with the right status code. */
export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args)
    } catch (e) {
      // Let Next.js handle its own control-flow errors (e.g. "this route is dynamic" during build).
      unstable_rethrow(e)
      if (e instanceof ZodError) {
        return Response.json({ error: "Invalid request", issues: e.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`) }, { status: 400 })
      }
      const status = (e as { status?: number }).status
      if (typeof status === "number" && status >= 400 && status < 500) return Response.json({ error: (e as Error).message }, { status })
      console.error(e)
      return Response.json({ error: "Something went wrong on the server" }, { status: 500 })
    }
  }
}

/** Read an uploaded CSV either from multipart form-data (field "file") or a raw text/csv body. */
export async function readCsvBody(req: Request): Promise<{ text: string; filename: string }> {
  const type = req.headers.get("content-type") ?? ""
  if (type.includes("multipart/form-data")) {
    const form = await req.formData()
    const file = form.get("file")
    if (!(file instanceof File)) throw Object.assign(new Error('Attach the CSV as form field "file"'), { status: 400 })
    if (file.size > 2_000_000) throw Object.assign(new Error("File is larger than 2 MB"), { status: 413 })
    return { text: await file.text(), filename: file.name || "upload.csv" }
  }
  const text = await req.text()
  if (text.length > 2_000_000) throw Object.assign(new Error("File is larger than 2 MB"), { status: 413 })
  return { text, filename: req.headers.get("x-filename") ?? "upload.csv" }
}

export const csvResponse = (csv: string, filename: string) =>
  new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${filename}"` } })
