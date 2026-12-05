import type { Metadata } from "next"
import { Suspense } from "react"
import { ReconView } from "@/components/desk/recon-view"
import { PageIntro, PageSkeleton } from "@/components/desk/ui"
import { listReconRuns, reconLines } from "@/lib/queries"
import { CYCLE } from "@/lib/recon"
import { database, plain } from "@/lib/server"

export const metadata: Metadata = { title: "COD reconciliation" }

export default function ReconPage({ searchParams }: PageProps<"/reconciliation">) {
  return (
    <Suspense fallback={<PageSkeleton cards={4} />}>
      <Recon searchParams={searchParams} />
    </Suspense>
  )
}

async function Recon({ searchParams }: { searchParams: PageProps<"/reconciliation">["searchParams"] }) {
  const sp = await searchParams
  const db = await database()
  const runs = plain(listReconRuns(db))
  const asked = Array.isArray(sp.run) ? sp.run[0] : sp.run
  const run = runs.find((r) => r.id === asked) ?? runs[0] ?? null
  return (
    <>
      <PageIntro title="COD reconciliation">
        When a courier delivers a cash-on-delivery parcel, it collects the cash and is supposed to pay it to the seller
        {" "}{CYCLE.lagDays} days later. The courier sends a remittance file listing what it paid. The desk matches every
        line to a delivered COD order by its tracking number (AWB) and flags four kinds of gap: short paid, paid too much,
        not paid at all, and paid for a parcel that is not ours. Every gap becomes a ticket.
      </PageIntro>
      <ReconView runs={runs} run={run} lines={run ? plain(reconLines(db, run.id)) : []} />
    </>
  )
}
