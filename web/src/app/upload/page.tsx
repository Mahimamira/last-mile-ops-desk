import type { Metadata } from "next"
import { Suspense } from "react"
import { UploadView } from "@/components/desk/upload-view"
import { PageIntro, PageSkeleton } from "@/components/desk/ui"
import { listBatches } from "@/lib/queries"
import { database, plain } from "@/lib/server"
import { BATCH_COLUMNS, RULE_BOOK } from "@/lib/validation"

export const metadata: Metadata = { title: "Seller file upload" }

export default function UploadPage() {
  return (
    <Suspense fallback={<PageSkeleton cards={0} />}>
      <Upload />
    </Suspense>
  )
}

async function Upload() {
  const db = await database()
  return (
    <>
      <PageIntro title="Seller file upload">
        Every morning the seller sends a CSV of new orders. Before anything is shipped, each row is checked against 12
        rules. Safe fixes are made automatically (for example &quot;Bombay&quot; becomes Mumbai, &quot;14/11/2026&quot;
        becomes 2026-11-14, &quot;₹1,299.00&quot; becomes 1299). Rows that are still wrong are held back and become
        tickets, so a person can check them with the seller. First check the file, then save it.
      </PageIntro>
      <UploadView batches={plain(listBatches(db))} rules={RULE_BOOK.map((r) => ({ ...r }))} columns={[...BATCH_COLUMNS]} />
    </>
  )
}
