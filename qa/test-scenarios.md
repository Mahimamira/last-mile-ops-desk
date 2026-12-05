# Test scenarios: Last Mile Ops Desk

Each scenario describes one real piece of work from start to finish, as the user would do it. The detailed test cases listed beside it in the table below cover that scenario step by step (see `test-cases.csv`).

| ID | Scenario | Who | Test cases |
|---|---|---|---|
| TS-01 | Morning check: what needs attention first | Team lead | TC-OV-01 to TC-OV-04, TC-TK-04 |
| TS-02 | Take a ticket, fix it, close it | Agent | TC-TK-08, TC-TK-10 to TC-TK-15 |
| TS-03 | A costly fix needs a second pair of eyes | Agent + team lead | TC-MC-01 to TC-MC-07 |
| TS-04 | An order is about to miss its delivery promise | System + agent | TC-SLA-01 to TC-SLA-07 |
| TS-05 | The seller's daily order file has bad rows | Agent | TC-BAT-01 to TC-BAT-22 |
| TS-06 | The seller's invoice does not match the order | Agent | TC-DOC-01 to TC-DOC-07 |
| TS-07 | The courier paid less COD money than it collected | Finance / agent | TC-REC-01 to TC-REC-07 |
| TS-08 | A customer calls about one order | Agent | TC-ORD-01 to TC-ORD-06 |
| TS-09 | Monthly review: where do delays come from | Team lead | TC-INS-01, TC-INS-02 |
| TS-10 | Proving who did what | Team lead / auditor | TC-MC-07, TC-REP-01 to TC-REP-04 |
| TS-11 | Things that should never go wrong | Anyone | TC-NF-01 to TC-NF-07 |

---

### TS-01 Morning check: what needs attention first
The team lead opens the Overview at the start of the shift. It should show today's numbers: orders, open tickets, orders past their promise date, COD cash still with couriers and items waiting for approval. It should also show a short list of the most urgent tickets, overdue ones first. Clicking a ticket opens it in the queue. The numbers must match what the queue shows.

### TS-02 Take a ticket, fix it, close it
An agent picks an unassigned ticket and starts it, which makes them the owner. They work on the problem, then resolve the ticket. To resolve it, they pick a reason code from a fixed list and write a note of at least 10 characters.

The system must block these moves:
- resolving a ticket before starting it
- another person resolving my ticket
- a reason code that isn't on the list
- a one-word note
- restarting a closed ticket

### TS-03 A costly fix needs a second pair of eyes
An agent resolves a ticket on an order worth ₹10,000 or more. The ticket does not close. It waits for the team lead, who either approves it or rejects it with a reason. Approved, it closes. Rejected, it goes back to the agent. An agent cannot approve, and nobody can approve their own work. Every step goes into the audit log.

### TS-04 An order is about to miss its delivery promise
Each order has a promise date: 5 days for metro cities and 7 for tier-2 cities. When an undelivered order is within 24 hours of that date, the system raises an "at risk" ticket (P2). If the date passes, that same ticket becomes a "breached" ticket (P1, 4-hour deadline); no second ticket is created. When the order is delivered, the ticket closes by itself. Running the check again changes nothing.

### TS-05 The seller's daily order file has bad rows
The agent uploads the seller's CSV and clicks Check file first. Nothing is saved at this step. The report shows:
- how many rows are fine
- how many rows were fixed automatically (city spellings, date formats, price text)
- each bad row, with the rule it broke (R01 to R12)

On Save, the good rows become orders and each bad row becomes a ticket. If the same file is uploaded again, its rows are caught as duplicates. A file with missing columns is refused.

### TS-06 The seller's invoice does not match the order
Every COD order above ₹3,000 needs its invoice checked. The agent opens the invoice and runs OCR. The system reads the order reference, customer name and amount, and compares them with the order. If they match, the invoice is marked Verified. If anything differs, it is marked Mismatch and an "Invoice mismatch" ticket is raised. The screen shows how confident the OCR was and how long it took.

### TS-07 The courier paid less COD money than it collected
The courier sends a file of COD payments, one line per AWB. The agent uploads it, and each line gets one of these statuses:
- **Matched:** paid amount is within ₹1 of the order amount
- **Short paid:** less money than expected
- **Excess paid:** more money than expected
- **Unknown AWB:** the AWB is not in the system
- **Duplicate:** already paid in an earlier file

Delivered COD orders that are missing from the file are marked Not remitted. Every problem line raises one ticket. Running the same file again does not count the money or the tickets twice.

### TS-08 A customer calls about one order
The agent searches by order ID, customer, city or AWB and opens the order. One screen shows:
- where the order is now
- when it was promised, and whether it is late
- its tickets
- its invoice check
- whether the courier has paid the COD money

### TS-09 Monthly review: where do delays come from
The team lead opens Insights. It shows the 2025 history by month, courier, region and delay reason, with a short list of findings. The charts and the table must show the same numbers.

### TS-10 Proving who did what
The audit log records every action on a ticket, with the time and the person: create, start, resolve, escalate, approve, reject and automatic close. Reports download as CSV files that open in Excel.

### TS-11 Things that should never go wrong
- Pages load in under a second.
- Times are shown in IST.
- Money is formatted correctly.
- A bad request gets a clear 400 error, not a crash.
- The production build is clean.
- The demo can be reset to a known state.
