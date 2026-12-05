"use client"
// Browser-side fetch helper for the desk's JSON API: shows the server's error message as a toast
// and returns null, so callers only handle the happy path.
import { toast } from "sonner"

export async function api<T = unknown>(url: string, init?: RequestInit): Promise<T | null> {
  let res: Response
  try {
    res = await fetch(url, init)
  } catch {
    toast.error("Could not reach the server")
    return null
  }
  const body = await res.json().catch(() => ({}))
  if (!res.ok) {
    const issues = Array.isArray(body.issues) ? body.issues.join("; ") : undefined
    toast.error(body.error ?? `Request failed (${res.status})`, { description: issues })
    return null
  }
  return body as T
}

export const json = (method: string, body: unknown): RequestInit => ({
  method, headers: { "content-type": "application/json" }, body: JSON.stringify(body),
})

export const TYPE_LABEL: Record<string, string> = {
  SLA: "Delivery promise (SLA)", VALIDATION: "Bad row in seller file", DOCUMENT: "Invoice mismatch", RECON: "COD money gap",
}
