import type { Metadata } from "next"
import { Suspense } from "react"
import { QueueView } from "@/components/desk/queue-view"
import { PageIntro, PageSkeleton } from "@/components/desk/ui"
import { listTickets } from "@/lib/queries"
import { RULES } from "@/lib/reference"
import { liveDatabase, plain } from "@/lib/server"
import { RESOLUTION_CODES } from "@/lib/tickets"

export const metadata: Metadata = { title: "Work queue" }

export default function QueuePage({ searchParams }: PageProps<"/queue">) {
  return (
    <Suspense fallback={<PageSkeleton cards={0} />}>
      <Queue searchParams={searchParams} />
    </Suspense>
  )
}

async function Queue({ searchParams }: { searchParams: PageProps<"/queue">["searchParams"] }) {
  const sp = await searchParams
  const db = await liveDatabase()
  const tickets = plain(listTickets(db, { limit: 1000 }))
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? ""

  return (
    <>
      <PageIntro title="Work queue">
        Every problem the desk has found, as a ticket with an owner and a deadline. Pick one, start it, fix the real
        issue, then close it with a reason. Deadlines: P1 {RULES.tatHours.P1} hours, P2 {RULES.tatHours.P2} hours,
        P3 {RULES.tatHours.P3} hours. Anything worth ₹{RULES.approvalAbove.toLocaleString("en-IN")} or more needs a
        second person (the team lead) to approve the fix.
      </PageIntro>
      <QueueView
        tickets={tickets}
        nowIso={new Date().toISOString()}
        initialTicket={one(sp.ticket)}
        initialType={one(sp.type)}
        resolutionCodes={RESOLUTION_CODES}
      />
    </>
  )
}
