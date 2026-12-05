# Standard Operating Procedure: Last Mile Ops Desk

| | |
|---|---|
| Applies to | Ops agents and the team lead who run the order back-office for the seller (Kaveri Retail, simulated) |
| Tool | Last Mile Ops Desk (this app) |
| Related | `sla-and-tat.md` (definitions), `flows.md` (diagrams) |

## 1. Purpose

Every problem with an order becomes a **ticket** with an owner, a priority and a deadline. Nothing is handled only over chat, where it can be forgotten. The desk handles four kinds of problem:

| Ticket type (as shown on screen) | Raised by | Example |
|---|---|---|
| VALIDATION ("Bad row in seller file") | Uploading the seller's daily order file | The pincode belongs to another city |
| SLA ("Delivery promise (SLA)") | The SLA watch, automatically | The order is due tomorrow and is still in transit |
| DOCUMENT ("Invoice mismatch") | The OCR invoice check | The invoice says ₹11,168 and the order says ₹12,068 |
| RECON ("COD money gap") | Uploading the courier's COD payment file | The courier paid ₹500 less than it collected |

## 2. Roles

| Role | Who (demo) | Can do |
|---|---|---|
| Agent (maker) | Mahima R, Priya K, Priya S | Assign, start, resolve and escalate tickets; upload files; run OCR |
| Team lead (checker) | Divya N | Everything an agent can, and also approve or reject resolutions that need approval |
| System | (automatic) | Raises SLA tickets, upgrades at-risk tickets to breached, and closes SLA tickets when the order is delivered |

Nobody can approve a resolution they submitted themselves. This is the four-eyes rule.

## 3. Ticket life cycle

```
Open ──start──▶ In progress ──resolve──▶ Resolved                         (below ₹10,000)
                     │
                     └──resolve──▶ Pending approval ──approve──▶ Resolved  (₹10,000 or more)
                                          └──reject (with a reason)──▶ In progress
Open / In progress ──escalate (with a reason)──▶ Escalated ──start──▶ In progress
```

The tool enforces these rules. Each one is a test case in `qa/`.

1. **Start** works only on an Open or Escalated ticket. If the ticket has no owner, the person who starts it becomes the owner.
2. **Resolve** works only on an In progress ticket, and only for its owner or a checker.
3. Every resolution needs a **reason code** from the fixed list for its type.
4. Every resolution also needs a **note of at least 10 characters** saying what was actually done. Write "UTR 4471 received for ₹500", not "done".
5. A ticket for **₹10,000 or more** goes to **Pending approval** instead of Resolved.
6. **Escalate** needs a note of at least 10 characters. It makes the ticket P1 with a 4-hour deadline.
7. **Assign** works only with one of the agents as the owner.
8. A Resolved ticket cannot be reopened.
9. Every action is written to the audit log, with the time and the person.

### Reason codes

| Type | Allowed reason codes |
|---|---|
| VALIDATION | Corrected and re-uploaded, Confirmed with seller, Duplicate removed, Order cancelled |
| SLA | Courier escalated, Customer informed, Re-shipped, Delivered |
| DOCUMENT | Corrected invoice received, Verified with seller, Order cancelled |
| RECON | Courier paid difference, Debit note raised, Data error corrected |

## 4. Procedures

### 4.1 Start of shift
1. Open **Overview**. Read the eight numbers and the "Needs attention" list, which shows overdue tickets first.
2. Open **Work queue → Overdue**. Everything there is already late, so take it first.
3. Open **Work queue → Unassigned**. Assign P1 tickets first, then P2, then P3.

### 4.2 Seller's daily order file (VALIDATION)
1. Open **Upload**, choose the seller's CSV and click **Check the file**. Nothing is saved at this step.
2. Read the report. It shows three things:
   - the rows accepted
   - the rows fixed automatically (city spellings, date formats, ₹ text and payment labels)
   - the rows held, with the rule (R01–R12) each one broke
3. If the numbers look wrong, for example almost every row is held, stop. Check the file with the seller before you save.
4. Click **Save**. The good rows become orders. Each held row becomes one P2 ticket, which shows the raw row and every error on it.
5. For each ticket, contact the seller and get the correct value. Then resolve the ticket with one of these codes: "Corrected and re-uploaded", "Confirmed with seller", "Duplicate removed" or "Order cancelled".

The 12 rules:

| Code | Rule | Code | Rule |
|---|---|---|---|
| R01 | A required field is missing | R07 | The price is not a number above zero |
| R02 | Duplicate order ID (in the file or already in the system) | R08 | The city is not served |
| R03 | The date is not a real calendar date | R09 | The pincode is not 6 digits, or not in that city |
| R04 | The order date is in the future (IST day) | R10 | The courier is not one of the five partners |
| R05 | The order is more than 30 days old | R11 | The payment mode cannot be recognised |
| R06 | The quantity is not a whole number from 1 to 20 | R12 | COD above ₹50,000 |

### 4.3 Delivery promise at risk or breached (SLA)
1. Open the ticket, then the order through the link in the ticket. Check the courier, the AWB, the last status and the promise date.
2. Chase the courier. If the hub does not answer within the ticket's TAT, **escalate** the ticket and write down what you tried.
3. If the order will be late, tell the customer.
4. Resolve the ticket with the matching reason code. If the order is delivered first, the system closes the ticket by itself.

### 4.4 Invoice check (DOCUMENT)
1. Every COD order above ₹3,000 is held until its invoice is checked. **Documents** lists these orders.
2. Open the document and click **Run OCR check**. The tool reads the order reference, customer name and amount from the invoice and compares them with the order.
3. If all three match, the document is Verified. The order moves from Placed to Packed and can ship.
4. If anything differs, the document is marked Mismatch and a P2 ticket is raised. Get a corrected invoice from the seller, or cancel the order.
5. If the OCR confidence is low or the scan is unclear, open the image and compare it by eye before you decide.

### 4.5 COD money from the courier (RECON)
1. Open **Reconciliation**, upload the courier's COD payment file and click **Match against our orders**. If any line has no amount, an amount that is not a number, or an amount below ₹0, the whole file is refused and the error names the line. Nothing is saved. Ask the courier for a corrected file.
2. Each line in the file gets one of these statuses:
   - **Matched:** the payment is within ₹1 of the order amount.
   - **Short paid:** the courier paid less than it collected.
   - **Excess paid:** the courier paid more than it collected.
   - **Unknown AWB:** the AWB does not match any of our orders.
   - **Duplicate:** the line was already paid in an earlier file.

   Delivered COD orders that are missing from the file are marked **Not remitted**.
3. Each problem raises one ticket. A gap of ₹10,000 or more is P1. An excess payment below ₹10,000 is P3. Anything else is P2. If the order already has an open ticket for the same gap, no second ticket is raised.
4. For Short paid or Not remitted, ask the courier for the balance and the UTR. Then resolve with "Courier paid difference" or "Debit note raised". For Unknown AWB, find which order the payment belongs to, or report it back to the courier.
5. Gaps of ₹10,000 or more go to the team lead for approval.

### 4.6 Maker-checker (team lead)
1. **Work queue → Approval** lists every ticket waiting for approval.
2. Read the reason code and the note. Check that the note describes the evidence: a UTR, a corrected invoice or a mail from the courier.
3. Click **Approve**, or **Reject** with a reason of at least 10 characters. A rejected ticket goes back to its owner as In progress.

### 4.7 End of shift
1. Every ticket you own that is still In progress should have a note saying where it stands.
2. Open **Reports** and download open-tickets.csv for the handover.

## 5. Records

- **Audit log:** every ticket action, file upload, OCR check and reconciliation run. See the Reports page, or call `GET /api/system/audit`.
- **Reports:** open-tickets.csv, couriers.csv and audit.csv.
- **Daily MIS:** the SQL is in `sql/queries.sql` and the results are in `sql/results.md`.
