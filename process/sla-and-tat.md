# SLA and TAT: definitions used by the desk

Two different clocks run at the desk. People mix them up, so here they are side by side.

| | SLA (Service Level Agreement) | TAT (Turnaround Time) |
|---|---|---|
| What it measures | How long the **customer** waits for the order | How long the **desk** takes to close a ticket |
| Starts | When the order is placed | When the ticket is created |
| Stops | When the order is delivered | When the ticket is resolved, or approved if it needs approval |
| Target | 5 days for a tier-1 (metro) city, 7 days for a tier-2 city | 4 h (P1), 24 h (P2), 48 h (P3) |
| Who owns it | The courier delivers; the desk chases the courier | The agent who owns the ticket |
| Where it shows | "Promised by" on every order, and the SLA tickets | "Due" on every ticket, and the Overdue tab in the queue |

All times are stored in UTC and shown in IST (UTC + 5:30). "Today" always means the calendar day in IST.

## SLA: the delivery promise

**Promise date** = order time + 5 days for a tier-1 city, or + 7 days for a tier-2 city.

| Order state | What the system does |
|---|---|
| Not delivered, more than 24 h before the promise | Nothing. |
| Not delivered, 24 h or less before the promise | Raises an **SLA at risk** ticket, priority **P2**. |
| Not delivered, promise date passed | Raises an **SLA breached** ticket, priority **P1**. If an at-risk ticket is already open, it upgrades that ticket to breached (P1, new 4 h deadline) instead of creating a second one. |
| Delivered, returned or cancelled | The system closes any open SLA ticket on the order. The reason is "Delivered" (or the order's final state). |

This check is called the **SLA watch**. It runs every time a page is opened, and you can also start it with `POST /api/system/sla-watch`. Running it twice in a row changes nothing, because the second run finds no new work.

**On-time delivery %** = orders delivered on or before the promise date ÷ all orders delivered in the same period. Orders that are not yet delivered are left out of both numbers. Late orders are the ones most likely to be still on the way, so a long or old period would look better than it really was. That is why the Overview shows only the last 7 days (see QA-BUG-06).

## TAT: how fast the desk works

**Due time** = the time the ticket was created + the TAT for its priority.

| Priority | TAT | Used for |
|---|---|---|
| P1 | 4 hours | SLA breached; a COD gap of ₹10,000 or more; any escalated ticket |
| P2 | 24 hours | SLA at risk; a bad row in the seller file; an invoice mismatch; COD short paid, not remitted or unknown AWB below ₹10,000 |
| P3 | 48 hours | COD paid in excess, below ₹10,000. The money is already with us, so nothing is lost while it waits. |

**Escalation:** escalating a ticket makes it P1. Its new due time is the earlier of two times: the old due time, or now + 4 hours. So escalating a ticket never gives it more time.

**Within TAT** means the ticket was resolved at or before its due time. For a ticket that needs approval, the clock stops when the checker approves it.

**Overdue** means the ticket is not resolved and its due time has passed.

**Average time to resolve** = the average of (resolved time − created time) for the tickets resolved in the period.

## Thresholds in one place

All of these values are set in one place, `RULES` in `web/src/lib/reference.ts`, so the code, the tests and this document always agree. The ₹1 tolerance is the one exception: it is in `web/src/lib/recon.ts`.

| Name | Value | Meaning |
|---|---|---|
| `approvalAbove` | ₹10,000 | A ticket for ₹10,000 or more needs a checker to approve its resolution. |
| `codLimit` | ₹50,000 | Cash on delivery is not allowed above this amount (rule R12). |
| `invoiceCheckCodAbove` | ₹3,000 | A COD order above this amount needs the seller's invoice checked before it ships. |
| `maxQty` | 20 | The largest quantity allowed on one order line (rule R06). |
| `staleDays` | 30 | Orders dated more than this many days ago are refused (rule R05). |
| `tatHours` | P1 4, P2 24, P3 48 | The TAT for each priority, in hours. |
| Reconciliation tolerance (`recon.ts`) | ₹1 | A COD payment within ₹1 of the order amount counts as Matched, to allow for rounding. |
