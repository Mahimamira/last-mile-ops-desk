# Proof: what the app actually did

Every picture here was taken by a script, not arranged by hand. `qa/selenium/src/test/java/desk/proof/ProofTour.java`
resets the demo database through the API, then clicks through the real flows in headless Chrome (1440 x 900) and
saves a picture after each step. The SQL in `sql/results.md` was run on the same database right after, so the
numbers in the pictures and in the SQL match.

All orders, people and money are **simulated**. There is no real customer data.

Last run: 5 Dec 2026, about 14:57 IST. To take them again:

```bash
cd web && npm run build && OPS_DB_PATH=/tmp/proof.db npx next start -p 3222
```

```bash
cd qa/selenium && mvn -q test -Dsuite=proof.xml -DbaseUrl=http://localhost:3222
```

IDs such as TKT-1073 are from this run. The demo data is regenerated relative to today, so another run picks
different IDs.

## The screens

| # | File | What it shows |
|---|---|---|
| 1 | `01-overview.png` | Start of shift. Eight numbers (on-time %, orders past their promise, open tickets, time to resolve, COD cash still with couriers, orders held for an invoice check, orders today, waiting for approval), the "Needs attention" list with overdue P1 tickets first, the courier scorecard and the team table. |
| 2 | `02-work-queue.png` | The work queue: every problem as a ticket with priority, kind, owner and a due time. Tabs for Open, Mine, Unassigned, Overdue, Needs approval and Resolved. |
| 3 | `03-ticket-sheet-overdue.png` | One overdue ticket opened from the Overdue tab: what is wrong, the deadline in red with how late it is, the order behind it, and the history. |
| 4 | `04-maker-pending-approval-agent-view.png` | **Maker.** Mahima R (agent) resolved TKT-1073, a P1 SLA breach on a ₹17,919 COD order (India Post, Bengaluru). Because it is ₹10,000 or more, it went to **Pending approval**, not Resolved. |
| 5 | `05-checker-approval-tab.png` | **Checker.** Divya N (team lead) opens the "Needs approval" tab and sees the ticket waiting. |
| 6 | `06-checker-before-approve.png` | The checker reads the reason code and note before deciding. Approve and Send back are shown because she is not the person who resolved it. |
| 7 | `07-checker-approved.png` | After Approve: the ticket is **Resolved**. |
| 7b | `07b-checker-approved-history.png` | The same ticket scrolled down: "Done by Mahima R", "Approved by Divya N (Team Lead)" and the full history with times. Two people, each step recorded. |
| 8 | `08-order-sheet.png` | The order behind that ticket (ORD-500290): placed, shipped, promised (tier-1 city, 5 days), and every ticket on the order. |
| 9 | `09-orders-late-only.png` | Orders with "Late only" on: every row is late or was late. |
| 10 | `10-seller-file-checked.png` | Seller file, **Check** step (nothing saved yet). 52 rows: 40 accepted, 12 held (one for each rule R01–R12), 24 fixed automatically, for example "Calcutta" to Kolkata, "05-Dec-2026" to 2026-12-05, "₹1,909.00" to 1909. |
| 11 | `11-seller-file-saved.png` | After **Save**: BATCH-0002 is listed with who uploaded it. 40 orders added, 12 tickets raised. |
| 12 | `12-queue-bad-row-tickets.png` | The work queue filtered to "Bad row in seller file": one P2 ticket per held row, each naming the row and the rule it broke. |
| 13 | `13-ocr-verified.png` | Invoice check. OCR (Tesseract) read the invoice image; order reference, customer name and amount all match the order, so it is Verified and the order can be packed. |
| 14 | `14-ocr-mismatch.png` | Invoice check that failed: DOC-0006 says ORD-500571 but the order is ORD-500578. Marked **Mismatch** and ticket TKT-1105 raised for a corrected invoice. |
| 15 | `15-documents-list.png` | The invoice list after the checks: waiting, verified and mismatch counts. |
| 16 | `16-cod-reconciliation.png` | COD reconciliation of today's courier file (RECON-0003): 34 lines, 29 matched, gap **₹21,708** owed to the seller. 9 problem lines (3 short paid, 1 paid too much, 4 not paid at all, 1 unknown AWB), each with its own ticket. |
| 17 | `17-insights-2025.png` | The 2025 analysis the desk was built on (5,941 simulated orders): 27% delivered late overall, 61.3% in festive weeks against 15.5% in normal weeks, India Post late on 63.2% of orders. |
| 18 | `18-reports-and-audit.png` | The three downloadable reports, the audit trail (every action with who and when), and the list of API routes. |
| 19 | `19-overview-after-the-shift.png` | The overview again after the work above, with the numbers changed by it. |

## Single widgets

The case study shows one card or one side sheet at a time, not the whole dashboard. The same `ProofTour.java` run
saves those as `w-*.png` (31 pictures). For each one it finds the element on the page, makes the window tall enough
to show all of it, and asks Chrome's DevTools screenshot command (`Page.captureScreenshot` with a clip) for just that
rectangle, at twice the pixel density.

| Screen | Widgets |
|---|---|
| Overview | `w-overview-kpis` (the eight numbers), `w-overview-flow` (orders in, deliveries out), `w-overview-attention` (needs attention now), `w-overview-courier-scorecard`, `w-overview-team` |
| Work queue and tickets | `w-queue`, `w-ticket-overdue`, `w-maker-pending-approval` (TKT-1073, agent view), `w-checker-approval-tab`, `w-checker-approved` (the same ticket, approved), `w-checker-own-resolution` (TKT-1085: the team lead resolved it herself, so there is no Approve button), `w-queue-bad-rows` |
| Orders | `w-order-sheet` |
| Seller file | `w-upload-pick-file`, `w-upload-report`, `w-upload-why-held`, `w-upload-rows`, `w-upload-rules` |
| Invoice check (OCR) | `w-ocr-verified`, `w-ocr-compare-verified`, `w-ocr-mismatch`, `w-ocr-compare-mismatch`, `w-ocr-invoice-mismatch` |
| COD reconciliation | `w-recon-summary`, `w-recon-lines` |
| Insights (2025) | `w-insights-findings`, `w-insights-monthly`, `w-insights-couriers`, `w-insights-regions` |
| Reports and audit | `w-reports-downloads`, `w-reports-audit` |

Cutting the invoice sheet out on its own showed that every side sheet was stuck at 384 px and the comparison table
was cut off (QA-BUG-17, in `qa/bug-reports.md`).

## The tests

| # | File | What it shows |
|---|---|---|
| 20 | `20-postman-newman-report.png` | Postman collection run with Newman: 73 requests (74 calls), **292 of 292 assertions passed**, 0 failed. Full report: `qa/postman/newman-report.html`. |
| 21 | `21-selenium-testng-report.png` | Selenium + TestNG UI suite: **31 of 31 passed**, 0 failed, every test listed by class (TestNG's emailable report). Full report: `qa/selenium/report/`. |
| 22 | `22-selenium-test-code.png` | One real Selenium test (`checkerCannotApproveOwnResolution`) next to the page-object methods it calls, with the saved run summary: "Tests run: 31, Failures: 0". The code is copied from the source files by the script, not typed. |
| – | `test-runs/vitest.txt` | Unit and flow tests (Vitest): **63 of 63 passed**. |

Screens 1–19 are taken by Selenium (`ProofTour.java`, above). Pictures 21 and 22 are made from the saved Selenium run
and the real source files by `proof/tools/selenium_images.py` (needs Chrome):

```bash
python3 proof/tools/selenium_images.py
```

## Where the rest of the proof is

| What | Where |
|---|---|
| 97 test cases, all run, with how each was checked | `qa/test-cases.csv` |
| 17 bugs found while building and testing, each with steps, cause, fix and the test that guards it | `qa/bug-reports.md` |
| Requirement → test case → bug traceability | `qa/traceability-matrix.md` |
| SQL used for the daily MIS, with results from this same database (8 data-integrity checks, all 0) | `sql/queries.sql`, `sql/results.md` |
| How the work is meant to be done | `process/sop.md`, `process/sla-and-tat.md`, `process/flows.md` |
