// Renders the seller's invoice as a PNG (next/og, i.e. Satori + Resvg). This stands in for the
// scanned invoice a seller would upload; the OCR step reads this image, not the database.

import { ImageResponse } from "next/og"
import { getDb } from "./db"
import type { DocRow } from "./documents"
import { SELLER } from "./reference"

const money = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export function invoiceElement(doc: DocRow, order: { category: string; quantity: number; city: string; order_date: string }) {
  const date = new Date(doc.uploaded_at).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
  const row = { display: "flex", justifyContent: "space-between", width: "100%" } as const
  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#ffffff", color: "#111111", padding: 56, fontSize: 26 }}>
      <div style={{ ...row, alignItems: "flex-start" }}>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 36, fontWeight: 700 }}>{SELLER.name}</div>
          <div style={{ fontSize: 22, color: "#444444" }}>{`GSTIN ${SELLER.gstin}  |  ${SELLER.city}`}</div>
        </div>
        <div style={{ fontSize: 34, fontWeight: 700, letterSpacing: 2 }}>TAX INVOICE</div>
      </div>
      <div style={{ height: 2, background: "#111111", margin: "28px 0" }} />
      <div style={{ ...row }}><div>{`Invoice No: ${doc.invoice_no}`}</div><div>{`Date: ${date}`}</div></div>
      <div style={{ ...row, marginTop: 12 }}><div>{`Order Ref: ${doc.billed_order_ref}`}</div><div>Payment: Cash on Delivery</div></div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 40 }}>
        <div style={{ fontWeight: 700 }}>Bill To:</div>
        <div style={{ fontSize: 30 }}>{doc.billed_name}</div>
        <div style={{ color: "#444444" }}>{order.city}</div>
      </div>
      <div style={{ display: "flex", flexDirection: "column", marginTop: 44, border: "2px solid #111111" }}>
        <div style={{ ...row, background: "#eeeeee", padding: "12px 18px", fontWeight: 700 }}>
          <div style={{ width: 420 }}>Item</div><div style={{ width: 90 }}>Qty</div><div style={{ width: 240 }}>Line total (Rs.)</div>
        </div>
        <div style={{ ...row, padding: "16px 18px" }}>
          <div style={{ width: 420 }}>{`${order.category} goods`}</div>
          <div style={{ width: 90 }}>{String(order.quantity)}</div>
          <div style={{ width: 240 }}>{money(doc.billed_amount)}</div>
        </div>
      </div>
      <div style={{ ...row, marginTop: 40, fontSize: 32, fontWeight: 700 }}>
        <div>Total payable</div><div>{`Rs. ${money(doc.billed_amount)}`}</div>
      </div>
      <div style={{ display: "flex", marginTop: "auto", fontSize: 20, color: "#555555" }}>
        Computer-generated invoice. Collect cash on delivery. Simulated document for the Last Mile Ops Desk demo.
      </div>
    </div>
  )
}

export function invoiceResponse(doc: DocRow) {
  const order = getDb().prepare("SELECT category, quantity, city, order_date FROM orders WHERE order_id = ?").get(doc.order_id) as
    { category: string; quantity: number; city: string; order_date: string }
  return new ImageResponse(invoiceElement(doc, order), { width: 1000, height: 1100 })
}

export async function renderInvoicePng(doc: DocRow): Promise<Buffer> {
  return Buffer.from(await invoiceResponse(doc).arrayBuffer())
}
