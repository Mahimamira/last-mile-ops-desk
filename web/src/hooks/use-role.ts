"use client"
// The acting role lives in a cookie so the API routes see it too. No login: this is a demo.
import { useSyncExternalStore } from "react"

export type Role = "agent" | "checker"
export const ROLE_COOKIE = "opsdesk_role"
export const ROLE_PEOPLE: Record<Role, { name: string; title: string }> = {
  agent: { name: "Mahima R", title: "Operations Associate" },
  checker: { name: "Divya N (Team Lead)", title: "Checker" },
}

const listeners = new Set<() => void>()
const read = (): Role => (typeof document !== "undefined" && document.cookie.includes(`${ROLE_COOKIE}=checker`) ? "checker" : "agent")

export function setRole(role: Role) {
  document.cookie = `${ROLE_COOKIE}=${role}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`
  listeners.forEach((l) => l())
}

export function useRole(): Role {
  return useSyncExternalStore(
    (l) => { listeners.add(l); return () => listeners.delete(l) },
    read,
    () => "agent",
  )
}
