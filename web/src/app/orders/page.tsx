import type { Metadata } from "next"
import { Suspense } from "react"
import { OrdersView } from "@/components/desk/orders-view"
import { PageIntro, PageSkeleton } from "@/components/desk/ui"
import { listOrders } from "@/lib/queries"
import { liveDatabase, plain } from "@/lib/server"

export const metadata: Metadata = { title: "Orders" }

export default function OrdersPage({ searchParams }: PageProps<"/orders">) {
  return (
    <Suspense fallback={<PageSkeleton cards={0} />}>
      <Orders searchParams={searchParams} />
    </Suspense>
  )
}

async function Orders({ searchParams }: { searchParams: PageProps<"/orders">["searchParams"] }) {
  const sp = await searchParams
  const db = await liveDatabase()
  const { rows, total } = listOrders(db, { limit: 1000 })
  const order = Array.isArray(sp.order) ? sp.order[0] : sp.order
  return (
    <>
      <PageIntro title="Orders">
        The last 14 days of orders for Kaveri Retail ({total.toLocaleString("en-IN")} orders). Each one has a promised
        delivery date: order date + 5 days for metro cities, + 7 days for tier-2 cities. Click an order to see its
        tickets, invoice check and COD payment.
      </PageIntro>
      <OrdersView orders={plain(rows)} nowIso={new Date().toISOString()} initialOrder={order ?? ""} />
    </>
  )
}
