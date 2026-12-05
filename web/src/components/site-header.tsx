"use client"

import { usePathname, useRouter } from "next/navigation"
import { useState } from "react"
import { RefreshCwIcon, RotateCcwIcon } from "lucide-react"
import { toast } from "sonner"
import { NAV } from "@/components/app-sidebar"
import { Button } from "@/components/ui/button"
import {
  Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog"
import { Separator } from "@/components/ui/separator"
import { SidebarTrigger } from "@/components/ui/sidebar"

export function SiteHeader() {
  const pathname = usePathname()
  const router = useRouter()
  const [busy, setBusy] = useState<"" | "sla" | "reset">("")
  const all: { title: string; url: string }[] = NAV.flatMap((g) => [...g.items])
  const title = all.find((i) => (i.url === "/" ? pathname === "/" : pathname.startsWith(i.url)))?.title ?? "Last Mile Ops Desk"

  async function runSla() {
    setBusy("sla")
    const res = await fetch("/api/system/sla-watch", { method: "POST" })
    const body = await res.json()
    setBusy("")
    if (!res.ok) return toast.error(body.error ?? "SLA watch failed")
    toast.success("SLA watch ran", { description: `${body.created} new, ${body.upgraded} upgraded to breach, ${body.autoClosed} closed (order delivered).` })
    router.refresh()
  }

  async function reset() {
    setBusy("reset")
    const res = await fetch("/api/system/reset", { method: "POST" })
    setBusy("")
    if (!res.ok) return toast.error("Reset failed")
    toast.success("Demo data reset", { description: "Fresh orders and tickets generated for today." })
    router.refresh()
  }

  return (
    <header className="sticky top-0 z-10 flex h-(--header-height) shrink-0 items-center gap-2 rounded-t-xl border-b bg-background/90 backdrop-blur transition-[width,height] ease-linear">
      <div className="flex w-full items-center gap-1 px-4 lg:gap-2 lg:px-6">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mx-2 data-[orientation=vertical]:h-4" />
        <h1 className="text-base font-medium" data-testid="page-title">{title}</h1>
        <div className="ml-auto flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={runSla} disabled={!!busy} data-testid="run-sla-watch">
            <RefreshCwIcon className={busy === "sla" ? "animate-spin" : ""} />
            <span className="hidden sm:inline">Run SLA watch</span>
          </Button>
          <Dialog>
            <DialogTrigger asChild>
              <Button variant="ghost" size="sm" disabled={!!busy} data-testid="reset-demo">
                <RotateCcwIcon className={busy === "reset" ? "animate-spin" : ""} />
                <span className="hidden sm:inline">Reset demo</span>
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Reset the demo data?</DialogTitle>
                <DialogDescription>
                  Every change made in this demo (uploads, ticket actions, checks) is thrown away and a fresh,
                  simulated set of orders and tickets is generated for today. This is the same for every visitor.
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <DialogClose asChild><Button variant="outline">Cancel</Button></DialogClose>
                <DialogClose asChild><Button onClick={reset} data-testid="confirm-reset">Reset</Button></DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </div>
    </header>
  )
}
