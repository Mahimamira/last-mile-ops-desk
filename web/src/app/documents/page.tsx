import type { Metadata } from "next"
import { Suspense } from "react"
import { DocumentsView } from "@/components/desk/documents-view"
import { PageIntro, PageSkeleton } from "@/components/desk/ui"
import { listDocuments } from "@/lib/queries"
import { RULES } from "@/lib/reference"
import { database, plain } from "@/lib/server"

export const metadata: Metadata = { title: "Invoice check (OCR)" }

export default function DocumentsPage({ searchParams }: PageProps<"/documents">) {
  return (
    <Suspense fallback={<PageSkeleton cards={0} />}>
      <Documents searchParams={searchParams} />
    </Suspense>
  )
}

async function Documents({ searchParams }: { searchParams: PageProps<"/documents">["searchParams"] }) {
  const sp = await searchParams
  const db = await database()
  const docs = plain(listDocuments(db)).map(({ ocr_json, ...d }) => ({ ...d, has_ocr: !!ocr_json }))
  const doc = Array.isArray(sp.doc) ? sp.doc[0] : sp.doc
  return (
    <>
      <PageIntro title="Invoice check (OCR)">
        Cash-on-delivery orders above ₹{RULES.invoiceCheckCodAbove.toLocaleString("en-IN")} are held until the
        seller&apos;s invoice is checked, because a wrong invoice on a COD parcel means the courier collects the wrong
        cash. The desk reads the invoice image with OCR (Tesseract) and compares three things with the order: order
        reference, customer name and amount. All three match: the order is released for packing. Anything else: a
        ticket is raised.
      </PageIntro>
      <DocumentsView docs={docs} initialDoc={doc ?? ""} />
    </>
  )
}
