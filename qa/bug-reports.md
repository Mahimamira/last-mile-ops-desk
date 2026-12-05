# Bug reports: Last Mile Ops Desk

These are the bugs found while building and testing the app. Each report has the steps to repeat the bug, what should have happened, what actually happened, the root cause, the fix, and the check that stops it from coming back.

**Severity levels**

- **Critical:** the app can't be used, or it gets money wrong.
- **Major:** a main feature gives a wrong result.
- **Minor:** something is wrong, but there is a workaround.
- **Trivial:** it only looks wrong.

| ID | Title | Severity | Area | Status |
|---|---|---|---|---|
| QA-BUG-01 | Running the courier file twice opens a second "not remitted" ticket for the same order | Major | Reconciliation | Fixed, regression test |
| QA-BUG-02 | Invoices already marked as checked carry wrong amounts in the demo data | Minor | Seed data / invoices | Fixed, regression test |
| QA-BUG-03 | Overview shows "0 orders placed today" when opened at night | Minor | Seed data / Overview | Fixed |
| QA-BUG-04 | Work queue crashes: "Only plain objects can be passed to Client Components" | Critical | Work queue | Fixed |
| QA-BUG-05 | A COD order of ₹78,503 exists although COD is capped at ₹50,000 | Major | Seed data / rules | Fixed, regression test |
| QA-BUG-06 | The "on-time, previous 7 days" comparison is misleading | Minor | Overview metric | Fixed (metric removed) |
| QA-BUG-07 | Between 00:00 and 05:30 IST every seller-file row is held as "date in the future" | Critical | Seller file validation | Fixed, regression test |
| QA-BUG-08 | Production build logs server errors on 4 API routes | Minor | API / build | Fixed |
| QA-BUG-09 | Negative money shown as "₹-487.20" | Trivial | UI formatting | Fixed |
| QA-BUG-10 | Escalated ticket becomes P1 but keeps its 24-hour deadline | Major | Ticket life cycle | Fixed, regression test |
| QA-BUG-11 | P3 priority is documented but never used | Minor | Business rules | Fixed, regression test |
| QA-BUG-12 | Sample courier file: IST date in the name, UTC date inside (00:00–05:30 IST) | Minor | API / samples | Fixed, regression test |
| QA-BUG-13 | A ticket can be assigned to a name that is not on the team | Major | Ticket life cycle | Fixed, regression test |
| QA-BUG-14 | Checker sees an Approve button on her own resolution | Minor | UI / maker-checker | Fixed, regression test |
| QA-BUG-15 | Orders search finds nothing for an AWB or a city, although the box says it searches them | Minor | UI / Orders | Fixed, regression test |
| QA-BUG-16 | Courier "paid" a negative amount (−₹311) on a short-paid COD line | Major | Reconciliation / data | Fixed, regression test |
| QA-BUG-17 | Side sheets are stuck at 384 px, so the invoice comparison table is cut off | Minor | UI / layout | Fixed, regression test |

Bugs 1–9 were found while the app was being built. Bugs 10–14 were found by the test suites, bugs 15 and 16 by a manual run of the test cases, and bug 17 while taking the screenshots for the case study:
- QA-BUG-10 and QA-BUG-11: a TAT check over every ticket through the API.
- QA-BUG-12 and QA-BUG-13: the Postman suite.
- QA-BUG-14: the Selenium suite.
- QA-BUG-15: manual test case TC-ORD-03 in the browser.
- QA-BUG-16: manual test case TC-REC-07 in the browser (the bug was in the row the filter showed).
- QA-BUG-17: the Selenium screenshot tour, when it cut out the invoice sheet on its own.

---

## QA-BUG-01: Running the courier file twice opens a second "not remitted" ticket for the same order

| | |
|---|---|
| Severity / priority | Major / P2 |
| Found by | Integration test written for the reconciliation flow |
| Environment | Vitest, fresh SQLite database |

**Steps**
1. Reset the data.
2. On Reconciliation, run today's sample courier file.
3. Run the same file again.
4. Run `SELECT order_id, COUNT(*) FROM tickets WHERE rule_code='RECON_MISSING' AND status!='Resolved' GROUP BY order_id HAVING COUNT(*)>1`.

**Expected:** if an order already has an open "not remitted" ticket, it gets no second one.

**Actual:** each run opened a new RECON_MISSING ticket for the same orders. The queue showed the same problem twice, so two people could end up working on it.

**Root cause:** the reconciliation created a ticket for every problem line. It never checked whether the order already had an open ticket for the same rule.

**Fix:** before it creates a ticket, the code now skips any order that already has an open ticket with the same rule code (`web/src/lib/recon.ts`).

**Regression check:** the test "finds every kind of gap in the sample file" in `flow.test.ts` checks that the query above returns no rows. Test case TC-REC-06.

## QA-BUG-02: Invoices already marked as checked carry wrong amounts in the demo data

| | |
|---|---|
| Severity / priority | Minor / P3 |
| Found by | Manual testing of the Documents page |

**Steps**
1. Reset the data and open Documents.
2. Open a document with the status Verified. Compare the invoice image with the order.

**Expected:** a Verified invoice matches its order.

**Actual:** some Verified invoices showed a different amount or name from the order.

**Root cause:** the seed gave every invoice a random "mistake type". That included invoices it then marked as already checked.

**Fix:** invoices that are already decided are now always generated exact. Only Pending invoices rotate through four kinds: exact, wrong amount, wrong name and wrong reference (`web/src/lib/seed.ts`).

**Regression check:** the test "reads a rendered invoice with OCR and verifies a matching one" in `flow.test.ts`. Test case TC-DOC-02.

## QA-BUG-03: Overview shows "0 orders placed today" when opened at night

| | |
|---|---|
| Severity / priority | Minor / P3 |
| Found by | Manual testing after midnight IST |

**Steps**
1. Reset the data at any time between 00:00 and 08:00 IST.
2. Open the Overview.

**Expected:** some orders placed today. An online shop gets orders at night too.

**Actual:** the card read "Orders placed today: 0", which also made the day look empty in screenshots.

**Root cause:** the seed only created orders between 08:00 and 23:00 IST.

**Fix:** about 12% of generated orders now fall between 00:00 and 08:00 IST.

**Regression check:** checked by hand at 03:44 IST after the fix. Test case TC-OV-01.

## QA-BUG-04: Work queue crashes with "Only plain objects can be passed to Client Components"

| | |
|---|---|
| Severity / priority | Critical / P1 |
| Found by | Manual testing, first load of /queue |
| Environment | Next.js 16 dev server, Chrome |

**Steps**
1. Open /queue.

**Expected:** the ticket list loads.

**Actual:** an error page. The server log said: "Only plain objects, and a few built-ins, can be passed to Client Components from Server Components. Classes or null prototypes are not supported."

**Root cause:** Node's built-in SQLite driver returns each row as an object with a null prototype. React won't pass such objects from a server component to a client component.

**Fix:** a `plain()` helper copies the rows into ordinary objects before they reach a client component (`web/src/lib/server.ts`). Every page that passes rows uses it.

**Regression check:** the Selenium suite and the page timing check (TC-NF-01) load every page.

## QA-BUG-05: A COD order of ₹78,503 exists although COD is capped at ₹50,000

| | |
|---|---|
| Severity / priority | Major / P2 |
| Found by | Manual testing. A reconciliation ticket showed a COD amount above the limit. |

**Steps**
1. Reset the data.
2. Run `SELECT order_id, amount FROM orders WHERE payment_mode='COD' AND amount > 50000`.

**Expected:** no rows. Rule R12 refuses COD above ₹50,000 in seller files, so the order system should never hold such an order.

**Actual:** one order of ₹78,503, with a COD reconciliation ticket raised on it.

**Root cause:** the seed chose the payment mode before it knew the order amount.

**Fix:** the seed now works out the amount first. If a COD order is above the limit, it switches the order to UPI (`web/src/lib/seed.ts`).

**Regression check:** the test "never creates a COD order above the COD limit (QA-BUG-05)" in `flow.test.ts`. Test case TC-BAT-18 covers the rule itself.

## QA-BUG-06: The "on-time, previous 7 days" comparison is misleading

| | |
|---|---|
| Severity / priority | Minor / P3 |
| Found by | Checking the Overview numbers against SQL |

**Steps**
1. On the Overview, compare "on-time, last 7 days" with "on-time, previous 7 days".

**Expected:** a fair week-on-week comparison.

**Actual:** the previous week's figure came out higher than it really was.

**Root cause:** the previous week still had orders that were not yet delivered, and the metric counted delivered orders only. Late orders are the ones most likely to be still undelivered, so leaving them out pushed the on-time rate up.

**Fix:** the comparison was removed rather than show a misleading number. The Overview now shows only "On-time delivery, last 7 days".

**Regression check:** the test "overview numbers are consistent" in `flow.test.ts`.

## QA-BUG-07: Between 00:00 and 05:30 IST every seller-file row is held as "date in the future"

| | |
|---|---|
| Severity / priority | Critical / P1 |
| Found by | Manual testing: uploading the sample file at 03:44 IST |

**Steps**
1. At any time between 00:00 and 05:30 IST, open Upload.
2. Use today's sample file and click Check file.

**Expected:** 40 rows accepted and 12 held, one for each rule.

**Actual:** 0 rows accepted and 52 held, all with R04 "order date is in the future".

**Root cause:** the code took "today" as the UTC calendar day. At 03:44 IST it is still the previous day in UTC, so every order dated today looked as if it were dated tomorrow.

**Fix:** "today" is now the IST calendar day (`web/src/lib/validation.ts`).

**Regression check:** the test "R04 uses the IST day: today's date is not 'future' at 03:30 IST (QA-BUG-07)" in `validation.test.ts`. Test case TC-BAT-10.

## QA-BUG-08: Production build logs server errors on 4 API routes

| | |
|---|---|
| Severity / priority | Minor / P3 |
| Found by | Reading the `next build` log |

**Steps**
1. Run `cd web && npm run build`.

**Expected:** a clean build log.

**Actual:** the build passed, but it printed "Something went wrong on the server" for 4 API routes.

**Root cause:** Next.js sends itself an internal signal when a route has to run at request time. The shared error wrapper `handle()` caught that signal and logged it as a server error.

**Fix:** the wrapper now calls `unstable_rethrow(e)` first, so Next.js's own signals pass through (`web/src/lib/server.ts`).

**Regression check:** the build log has 0 error lines. Test case TC-NF-02.

## QA-BUG-09: Negative money shown as "₹-487.20"

| | |
|---|---|
| Severity / priority | Trivial / P4 |
| Found by | Manual testing of the reconciliation lines |

**Steps**
1. Run the courier file and look at the difference on a Short paid line.

**Expected:** "−₹487.20".

**Actual:** "₹-487.20".

**Root cause:** the formatter put the rupee sign in front of the number, and the number kept its own minus sign.

**Fix:** `inr()` now prints the minus sign first, then the rupee sign, then the amount without its sign (`web/src/lib/format.ts`).

**Regression check:** test case TC-NF-05.

## QA-BUG-10: Escalated ticket becomes P1 but keeps its 24-hour deadline

| | |
|---|---|
| Severity / priority | Major / P2 |
| Found by | A TAT check through the API: for every ticket, due time − created time was compared with its priority |

**Steps**
1. Open a P2 ticket (24 h TAT) and escalate it with a note.
2. Look at its priority and its due time.

**Expected:** the ticket is P1, so it is due within 4 hours.

**Actual:** the ticket was P1, but it was still due 24 hours after it was created. Two escalated tickets in the demo data had this problem. An escalated ticket could not show as overdue for up to a day.

**Root cause:** escalate changed `priority` and left `due_at` as it was.

**Fix:** on escalate, the due time becomes the earlier of the old due time and now + 4 hours. Escalating never gives a ticket more time (`web/src/lib/tickets.ts`).

**Regression check:** Vitest tests "escalating a P2 ticket makes it P1 and due within 4 hours" and "escalating never gives a ticket more time than it had"; Postman TC-API-071; test case TC-TK-18.

## QA-BUG-11: P3 priority is documented but never used

| | |
|---|---|
| Severity / priority | Minor / P3 |
| Found by | The same TAT check: the API returned no P3 tickets at all |

**Expected:** the 48-hour P3 TAT in the SOP and the test plan applies to some kind of ticket.

**Actual:** no rule ever created a P3 ticket. The documents described a rule the system did not have.

**Fix:** a COD payment that is **more** than the order amount (excess paid) and below ₹10,000 is now P3. The money is already with the seller, so nothing is lost while the ticket waits. The SOP and `process/sla-and-tat.md` say the same (`web/src/lib/recon.ts`).

**Regression check:** Vitest test "excess payments below ₹10,000 are P3"; Postman TC-API-072.

## QA-BUG-12: Sample courier file has the IST date in its name but the UTC date inside

| | |
|---|---|
| Severity / priority | Minor / P3 |
| Found by | The Postman suite (logged there as API-BUG-01), run at 04:03 IST |

**Steps**
1. Between 00:00 and 05:30 IST, run `GET /api/samples/remittance.csv`.

**Expected:** every line's `remittance_date`, and the date inside each UTR, matches the date in the file name.

**Actual:** the file was named `cod_remittance_2026-12-05.csv`, but every line said `2026-12-04`.

**Root cause:** the same mistake as QA-BUG-07. The file name used the IST day and the lines used the UTC day.

**Fix:** the sample file now uses the IST day everywhere (`web/src/lib/recon.ts`).

**Regression check:** Postman TC-API-060, which passed at 04:15 IST, inside the hours when the bug showed; Vitest test "sample remittance file uses the IST date at 03:30 IST"; test case TC-REC-08.

## QA-BUG-13: A ticket can be assigned to a name that is not on the team

| | |
|---|---|
| Severity / priority | Major / P2 |
| Found by | The Postman suite (exploratory request) |

**Steps**
1. Send `PATCH /api/tickets/{id}` with `{"action":"assign","owner":"Nobody Here"}`.
2. Try to resolve the ticket as any agent.

**Expected:** a 400 error, because the owner has to be a real person on the desk.

**Actual:** the request returned 200. After that, no agent could resolve the ticket ("Only the owner (Nobody Here) can resolve this ticket"); only the checker could.

**Root cause:** `assign` accepted any text of 1 to 40 characters.

**Fix:** the owner must be one of the agents or the checker. Any other name gets a 400 that lists the allowed names (`web/src/lib/tickets.ts`).

**Regression check:** Postman TC-API-070; Vitest test "assign accepts only real people"; test case TC-TK-19.

## QA-BUG-14: Checker sees an Approve button on her own resolution

| | |
|---|---|
| Severity / priority | Minor / P3 |
| Found by | The Selenium suite |

**Steps**
1. Switch the role to checker. Start and resolve a ticket worth ₹10,000 or more.
2. Look at the ticket sheet.

**Expected:** no Approve button, because nobody can approve their own work.

**Actual:** the Approve button was shown. Clicking it gave the error "You cannot approve your own resolution". The server enforced the rule correctly, but the screen offered an action that could never work.

**Fix:** the Approve and Send back buttons are hidden when the checker is the person who submitted the resolution. A note explains that another checker has to approve it (`web/src/components/desk/queue-view.tsx`).

**Regression check:** Selenium `TicketLifecycleTest.checkerCannotApproveOwnResolution` now checks that the button is absent and that the note is shown; test case TC-MC-08. Postman TC-API-032 still checks that the server refuses with a 403.

## QA-BUG-15: Orders search finds nothing for an AWB or a city, although the box says it searches them

| | |
|---|---|
| Severity / priority | Minor / P3 |
| Found by | Manual run of TC-ORD-03 in the browser (5 Dec 2026) |

**Steps**
1. Open Orders.
2. Type the AWB of an order shown in the list, for example `EE1120114495`, into "Search order, customer, city or AWB…".

**Expected:** that one order is listed.

**Actual:** "Nothing here." Typing a city (for example "Bhubaneswar") gave the same result.

**Root cause:** the shared table searched only the values of its columns. The AWB is not a column, and the city is shown inside the Customer column but stored in a different field, so neither was ever searched. The placeholder promised more than the search did.

**Fix:** the table takes an optional `searchText` for fields that are not columns. The Orders table passes order ID, customer, city, AWB and pincode (`web/src/components/desk/data-table.tsx`, `orders-view.tsx`).

**Regression check:** Selenium `OrdersTest.searchByAwbFindsTheOrder` takes a real order and AWB from `/api/orders` and checks that the search returns exactly that order; test case TC-ORD-03.

## QA-BUG-16: Courier "paid" a negative amount (−₹311) on a short-paid COD line

| | |
|---|---|
| Severity / priority | Major / P2 (it gets money wrong) |
| Found by | Manual run of TC-REC-07 in the browser (5 Dec 2026) |

**Steps**
1. Reset the demo. Open COD reconciliation, run RECON-0001.
2. Filter the lines by "Short paid".

**Expected:** the courier paid less than it collected, but never less than ₹0.

**Actual:** `EE0428712029 / ORD-500016`: collected ₹389.00, paid to us **−₹311.00**, difference −₹700.00. A courier cannot pay a negative amount; the gap was counted as ₹700 on a ₹389 order.

**Root cause:** two gaps.
1. The file generator (used for the seeded runs and for "Use today's sample") made a short payment by taking ₹100–₹1,200 off the order amount, without checking that the order was bigger than that.
2. The matcher accepted any number in `cod_amount`, including a negative one, and counted a blank or unreadable amount as ₹0.

**Fix:** the generator never takes off more than 40% of the order. The matcher now refuses the whole file with 400 if any line's amount is missing, not a number or below 0, and names the line (`web/src/lib/recon.ts`). Refusing the whole file matches how a missing column is handled: the courier sends a corrected file, and nothing is half-counted.

**Regression check:** Vitest "COD amounts are never negative" (no negative amount in the seeded runs; the sample file has no amount of 0 or less on 60 different days; a file with "-311.00", "" or "abc" is refused and no run is saved). With the old generator the seed itself now fails, so the bug cannot come back unnoticed. Postman TC-API-073. Test case TC-REC-09.

## QA-BUG-17: Side sheets are stuck at 384 px, so the invoice comparison table is cut off

| | |
|---|---|
| Severity / priority | Minor / P3 (nothing is lost, but a reader can miss what the invoice says) |
| Found by | The Selenium screenshot tour (`ProofTour.java`), 5 Dec 2026 |

**Steps**
1. Open Documents on a 1440 px wide screen. Open a Pending invoice and click Run OCR.
2. Look at the table "Order vs what the invoice says".

**Expected:** the invoice sheet is about 670 px wide (the code asks for `sm:max-w-2xl`) and all three columns are visible.

**Actual:** the sheet is 384 px wide. The third column header reads "Invoice says (OC" and the column runs off the right edge. The ticket and order sheets were also 384 px instead of the 576 px asked for. Nobody noticed on the full-page screenshots, because the sheet sat next to the page; it showed only when the tour cut the sheet out on its own.

**Root cause:** the shared sheet component sets its width with a side-specific class, `data-[side=right]:sm:max-w-sm`. The views passed `sm:max-w-2xl`. Both apply at the same screen width, but the side-specific one is the more specific CSS rule, so it always won, and the class merger did not drop it because the two are written with different conditions.

**Fix:** the three views pass their width with the same condition, `data-[side=right]:sm:max-w-2xl` (documents) and `data-[side=right]:sm:max-w-xl` (tickets, orders), so it replaces the default (`web/src/components/desk/documents-view.tsx`, `queue-view.tsx`, `orders-view.tsx`).

**Regression check:** Selenium `DocumentsTest.runOcrOnPendingInvoice` now also checks that the sheet is at least 600 px wide and that the comparison table is not wider than its box. I ran it against the old build first: it failed with "Document sheet width: 384". On the fixed build it passes.
