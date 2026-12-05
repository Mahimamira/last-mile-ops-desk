# Last Mile Ops Desk: case study

**The designed version of this page is [`index.html`](index.html)** (open it in a browser). This file has the same
text, in the same order, so it can be read on GitHub.

![The Overview page of Last Mile Ops Desk](images/01-overview-top.png)

**Last Mile Ops Desk** · portfolio project, simulated data

## Turning every delivery problem into a ticket someone has to close

### At-A-Glance

An online seller ships thousands of orders through several couriers. Things go wrong after an order is placed: a
bad address in the seller's file, a parcel that misses its delivery date, an invoice with the wrong amount, COD cash
the courier never pays back. Usually the ops team finds out late, from a customer or a spreadsheet.

Last Mile Ops Desk is a web app for that team. It runs four checks, and **every problem it finds becomes a ticket**
with an owner, a deadline and a record of who did what. Large amounts need a second person to approve.

### What I did

1. Analysed a year of order history (5,941 simulated orders) with SQL to find where deliveries go wrong.
2. Wrote the rules and the process down: 12 checks for the seller's file, delivery promises (SLA), ticket deadlines
   (TAT), the ticket life cycle, maker-checker, an SOP and five process flows.
3. Built the web app: eight screens and an API, using the same numbers as the written rules.
4. Planned and ran the testing: a test plan, 11 scenarios and 97 test cases, run by hand and automated with
   Postman, Selenium and Vitest.
5. Found, reported and fixed 17 bugs, each with a test that guards it.

| My Role | Team | Timeline | Tools |
|---|---|---|---|
| Solo. Analysis, rules and process, the web app, test planning and testing. | Just me | Chennai, December 2026 | SQL, Next.js, SQLite, shadcn/ui, Tesseract OCR, Postman + Newman, Selenium + Java + TestNG, Vitest |

---

## Highlights

**One work queue, fed by four checks: caught early, owned and logged.** The desk checks the seller's file before
anything ships, watches every delivery promise, reads COD invoices and matches the courier's COD payments line by
line. Each picture below is the part of the app it describes.

### Check the File Before It Ships

Every row of the seller's daily file is checked against **12 rules**: missing fields, duplicate order IDs, a pincode
from another city, COD over ₹50,000 and more. Safe things are fixed automatically ("Calcutta" → Kolkata). You see
the report first; **nothing is saved until you click Save.**

![Why rows were held: the 12 rules and how many rows broke each one](images/w-upload-why-held.png)

### One Queue, One Owner

Every problem from every check lands in one table. Each ticket has an owner, a priority and a deadline: **P1 in 4
hours, P2 in 24, P3 in 48.** Tabs split it into Mine, Unassigned, Overdue and Needs approval.

![The work queue](images/w-queue.png)

### Two People for Big Amounts

A ticket worth **₹10,000 or more** goes to the team lead after it is resolved. Nobody can approve their own work, and
both steps stay in the ticket's history.

![Ticket TKT-1073 in Pending approval](images/w-maker-pending-approval.png)

### Read the Invoice

COD orders above ₹3,000 wait for the seller's invoice. **OCR reads the order number, the name and the amount** from
the image and compares them with the order. Any difference opens a ticket.

![OCR comparison: the order says ORD-500578, the invoice says ORD-500571](images/w-ocr-compare-mismatch.png)

### Every Rupee Back

The courier's payment file is matched against our delivered COD orders by tracking number, within ±₹1. **Short paid,
paid too much, not paid, or not our parcel**: each one becomes a ticket with the amount.

![Reconciliation lines, each problem with its ticket](images/w-recon-lines.png)

### A Record of Who Did What

Every upload, check, assignment, resolution and approval is written to an **audit trail** with the person and the
time. Daily reports (open tickets, courier scorecard, audit) download as CSV.

![Audit trail](images/w-reports-audit.png)

---

## DISCOVER: Where Deliveries Go Wrong

Before building anything, I looked at a year of order history for an Indian online seller: 2025, 5,941 orders,
simulated. I wrote 15 SQL queries to see where orders go wrong after they are placed, and how often. The findings are
inside the app on an Insights page.

![Findings card on the Insights page](images/w-insights-findings.png)

*The findings card on the Insights page. Each line is a query in `sql/queries.sql`.*

| Late deliveries by courier | Late deliveries by region |
|---|---|
| ![](images/w-insights-couriers.png) | ![](images/w-insights-regions.png) |

**Most orders are fine.** The ones that are not cost money and customers: a parcel sent to the wrong address, a
delivery that misses its promised date, COD cash that the courier collects and never fully pays back.

But the real question was:

> **"Does anyone check every order, every day?"**

## PROBLEM SPACE: Short Answer is… No.

The numbers showed how much slips through when nobody does:

1. **27%** of orders that reached the customer arrived after the promised date.
2. **61.3%** were late in festive weeks, against 15.5% in normal weeks.
3. **63.2%** of India Post's orders were late. The best courier, BlueDart, was late on 12.1%.
4. **2.7×**: COD orders were cancelled 7.7% of the time, prepaid orders 2.9%.
5. **3.07 / 5** was the average rating of a late order. On-time orders got 4.19.

### Beyond the Numbers

Knowing that India Post is late does not fix anything on a given morning. So I compared the numbers with what the
operations job descriptions I was applying to ask for: **SLA and TAT tracking, reconciliation, MIS reports and
SOPs.** That narrowed it down to two problems:

- **Found too late.** A bad row is found after the parcel ships. A late order is found when the customer calls. A
  COD gap is found at month end, if at all.
- **No proof.** A spreadsheet does not say who changed a row, who decided a ₹45,000 problem was solved, or whether
  anyone checked their work.

## HYPOTHESIS: Core Principle

**Nothing Gets Lost.** An ops team is busy and works in shifts. If a problem can sit in a file without an owner, it
will. My goal was that every problem the desk finds has a clear next step and a person responsible for it, and that
anyone can see later what happened. To get there, I worked from three rules:

1. **Catch It Before It Ships.** Check the file and the invoice before money or parcels move.
2. **Give Every Problem an Owner and a Deadline.** One queue. A priority decides the deadline.
3. **Make Big Money Need Two People.** Maker-checker for ₹10,000 or more, and a log of every action.

---

## PROCESS: How I Worked, From Start to End

The work went in this order. Each step left a file behind, so anyone can check it.

| # | Step | What it was | Output |
|---|---|---|---|
| 1 | **Analyse** | Fifteen SQL queries over the 2025 history and the live desk data: late rates by courier, region and month, COD cash still with couriers, team workload, data-quality checks. | `sql/queries.sql`, `sql/results.md` |
| 2 | **Write the rules down** | The delivery promise (5 days metro, 7 days tier-2), ticket deadlines by priority, the 12 file rules, the ₹10,000 approval limit, the ±₹1 matching tolerance. Exact numbers, in one place. | `process/sla-and-tat.md` |
| 3 | **Design the process** | Who does what (agent, team lead), the ticket life cycle, the reason codes for closing a ticket, and step-by-step procedures for the start of a shift, each kind of problem, and the end of a shift. Five flow diagrams. | `process/sop.md`, `process/flows.md` |
| 4 | **Build** | A web app with eight screens and an API. The main limits from step 2 (₹10,000, ₹50,000, ₹3,000, the deadlines) sit in one place in the code, so the app, the SOP and the tests use the same numbers. | `web/` (Next.js, SQLite, shadcn/ui, Tesseract OCR) |
| 5 | **Plan the testing** | A test plan (scope, approach, entry and exit criteria), 11 real-life scenarios, 97 test cases and a matrix that links each of the 13 requirements to its tests. | `qa/test-plan.md`, `qa/test-scenarios.md`, `qa/test-cases.csv`, `qa/traceability-matrix.md` |
| 6 | **Test by hand, then automate** | 38 of the cases were run by hand in the browser. Then API tests in Postman, UI tests in Selenium and code tests in Vitest. | `qa/postman/`, `qa/selenium/`, `web/tests/` |
| 7 | **Report, fix, guard** | Every bug got a report: steps, expected, actual, cause, fix and the test that now stops it from coming back. The reports are also a CSV that can be imported into Jira. | `qa/bug-reports.md`, `qa/jira-import.csv` |
| 8 | **Record the proof** | A Selenium script clicks through every flow on a fresh database and saves the pictures used on this page. The SQL checks are run on that same database. | `proof/` |

### The Ticket Life Cycle

This is the core of the process. Every problem from every check follows the same path, and the app refuses any step
that is not on it.

```text
Open ──start──▶ In progress ──resolve, under ₹10,000──▶ Resolved
In progress ──resolve, ₹10,000 or more──▶ Pending approval ──team lead approves──▶ Resolved
Pending approval ──sent back, with a reason──▶ In progress
Open or In progress ──escalate, with a reason──▶ Escalated (P1, due in 4 h) ──start──▶ In progress
```

To resolve a ticket you pick a **reason code** from a fixed list and write a **note of at least 10 characters**:
"UTR 4471 received for ₹500", not "done". A resolved ticket cannot be reopened. Every step is written to the audit
trail.

---

## Exploration

How each part works, what it looks like, and what testing changed.

### 01. Checking the File Before Saving It · *Catch it early*

The seller sends a daily order file. My first question was what to do with a row that is slightly wrong.

**Fix it or hold it?**

- Some mistakes only change the format, not the meaning: "Calcutta", "05-Dec-2026", "₹1,299.00".
- Others change where a parcel goes or how much cash is collected: a pincode from another city, the same order
  twice, COD over ₹50,000.

So the desk **fixes the first kind automatically and records each fix**, and **holds the second kind** as a ticket
that names the row and the rule. Clicking Check shows this report; nothing is saved yet.

![File check summary](images/w-upload-report.png)

*Today's sample file: 52 rows, 40 accepted, 12 held, 24 fixed automatically.*

![Row by row table](images/w-upload-rows.png)

*Row by row: what was fixed, what was held and why. After Save, each held row is a P2 ticket.*

Then testing found the worst bug of the project. I uploaded the file at **3:44 in the morning** and all 52 rows were
held as "date in the future". The check used the UTC date, which in India is still yesterday until 5:30 am. A
night-shift upload would have stopped every order. It now uses the Indian date, and a test runs the check at 3:30 am
IST.

### 02. Deadlines by Priority · *Owner and deadline*

Every order has a delivery promise: **5 days for metro cities, 7 for tier-2.** The desk checks every undelivered
order. Due within 24 hours: an "at risk" ticket. Past the promise: a "breached" ticket.

Each ticket gets a deadline from its priority: **P1 in 4 hours, P2 in 24, P3 in 48.** The overview lists the late
ones first.

![Needs attention now](images/w-overview-attention.png)

*"Needs attention now" on the overview: overdue first, then by priority and due time.*

Opening a ticket shows what is wrong, the deadline, the order behind it and its history.

![An overdue ticket](images/w-ticket-overdue.png)

Testing changed one rule here: an escalated ticket became P1 but kept its old 24-hour deadline. Now escalating sets
the deadline to 4 hours from then (or keeps the old one if it is sooner).

### 03. Two People for ₹10,000 or More · *Two people*

When an agent resolves a ticket worth ₹10,000 or more, it goes to **Pending approval**, not Resolved. The team lead
reads the note and approves it or sends it back.

| A) Mahima R resolves TKT-1073 (₹17,919): pending | B) Divya N (team lead) approves: both steps in the history |
|---|---|
| ![](images/w-maker-pending-approval.png) | ![](images/w-checker-approved.png) |

Two details came from testing:

- **"₹10,000 or more", not "above ₹10,000".** A ticket of exactly ₹10,000 has to be checked. I wrote the rule down
  exactly and added a test for ₹10,000 and for ₹9,999.99.
- **No Approve button on your own work.** The Selenium suite found that the team lead saw an Approve button on a
  ticket she had resolved herself. The server refused the click, but the screen offered an action that could never
  work. The button is now hidden, with a note explaining why.

![The team lead's own resolution: no Approve button](images/w-checker-own-resolution.png)

*The team lead resolved TKT-1085 herself: no Approve button, and the reason is shown.*

### 04. Reading the Invoice with OCR · *Evidence*

On a COD order, a wrong invoice means the courier collects the wrong amount at the door. So COD orders above ₹3,000
wait for the seller's invoice. Tesseract OCR reads the order number, the customer name and the amount from the
image, and the desk compares each one with the order.

| A) The invoice the seller sent | B) What OCR read, compared with the order |
|---|---|
| ![](images/w-ocr-invoice-mismatch.png) | ![](images/w-ocr-compare-mismatch.png) |

Here the invoice attached to ORD-500578 says **ORD-500571**. The name and the amount match, but the order number does
not, so the document is marked Mismatch and ticket TKT-1105 asks the seller for a corrected invoice. When all three
match, the invoice is Verified and the order can be packed.

This screen also had a bug that nobody noticed until the screenshots for this page were taken: the sheet was only
384 px wide and the "Invoice says" column was cut off. More on that in the Testing section.

### 05. Matching the COD Cash · *Money*

The courier collects COD cash at the door and pays it to the seller a few days later, with a file listing each
parcel. The desk matches every line to our delivered COD orders by tracking number. A difference of up to **±₹1**
counts as a match, because couriers round (₹1,299 for ₹1,299.40). Anything more is a real gap.

![Reconciliation summary](images/w-recon-summary.png)

*Today's courier file: 34 lines, 29 matched, ₹21,708 still owed. Nine problem lines, nine tickets.*

Checking a filter by hand, I found a courier line that **"paid" minus ₹311** on a ₹389 order. The sample generator
had no floor, and the matcher accepted negative amounts. Now a file with a negative or missing amount is refused, and
the error names the line. I put the old code back to confirm the new tests fail on it.

### 06. One Screen for the Start of a Shift · *MIS*

The team lead's first question every morning is "how bad is it today?". The overview answers it with eight numbers.
Each one says how it is counted, so nobody has to guess.

![The eight overview numbers](images/w-overview-kpis.png)

| Courier scorecard, 14 days | Team, 7 days |
|---|---|
| ![](images/w-overview-courier-scorecard.png) | ![](images/w-overview-team.png) |

The same numbers download as CSV reports for the daily MIS: open tickets, courier scorecard and the audit trail.

![Report downloads](images/w-reports-downloads.png)

---

## TESTING: How I Tested It, Step by Step

The tool has not been used by a real ops team, so I can't show time saved or money recovered. What I can show is
that it does what the rules say. I tested it at four levels: by hand, through the API, through the screen, and in the
code.

### 1. Plan

I started with a **test plan**: what is in scope (8 screens, 16 API routes, the business rules), what is not (login,
load testing, browsers other than Chrome), and when testing is done. Then **11 scenarios** written as real situations
("The courier paid less COD money than it collected"), and **97 test cases** under them.

| Type of case | How many |
|---|---|
| Positive (it works when used right) | 42 |
| Negative (it refuses wrong input) | 29 |
| Boundary (₹10,000 exactly, a 9-character note, 00:00–05:30 IST) | 9 |
| UI, API, state transition, performance, build | 17 |

Each case has steps, test data, the expected result, how it was run and the result. A **traceability matrix** links
each of the 13 requirements to its cases and to the bugs found in it, so a gap shows up as an empty row.

### 2. Run by Hand

38 cases were run by hand in Chrome, and I wrote down what I saw, for example "TKT-1001 created 07:29 UTC, shown as
12:59 IST". Two bugs came from this: the Orders search did not search tracking numbers, and a courier line that
"paid" a negative amount.

### 3. API Tests with Postman

A Postman collection of **73 requests in 11 folders**: setup, orders, the ticket life cycle, maker-checker, wrong
inputs, the seller file, OCR, reconciliation, reports and regression checks. Every request checks the status code,
the shape of the reply, the business rule behind it and the response time (under 2 seconds, OCR under 15). Requests
pass IDs to each other through collection variables, so the run follows a real flow. Newman runs it from the command
line and writes an HTML report.

![Newman report: 292 assertions, 0 failed](images/20-postman-newman-report-top.png)

*Newman: 292 of 292 assertions passed. Two bugs came from this suite.*

### 4. UI Tests with Selenium

**Selenium** drives a real Chrome browser from code: it opens pages, clicks, types and reads what is on the screen,
the way a user would. I wrote the tests in **Java** with **TestNG**, which runs them and writes the report, and
**Maven**, which builds and starts everything with one command.

The tests use the **Page Object Model**. Each screen has a class (13 in all) that knows where its buttons and tables
are: `QueuePage`, `TicketSheet`, `UploadPage` and so on. A test only calls those methods, like `sheet.resolve(note)`,
so it reads like the steps a person would take. If a screen changes, only its page class changes.

![A Selenium test and the page-object methods it calls](images/22-selenium-test-code.png)

*A real test from the suite (left) and the page-object methods it calls (right). Copied from the source files by a
script.*

**What happens in one run**

- Before the first test, the suite calls the app's reset API, so every run starts from the same fresh data.
- Each test opens its own headless Chrome at 1440 × 900. Selenium Manager finds the right driver.
- The test clicks through the screen. Page objects wait for each element to appear instead of pausing for a fixed
  time, so the tests do not depend on luck.
- The test checks what is on the screen with TestNG asserts.
- After every test a screenshot is saved, with `_FAILED` in the name if it failed.

| Test class | Tests | What it checks |
|---|---|---|
| TicketLifecycleTest | 4 | A ticket under ₹10,000 goes Assign → Start → Resolve; a 9-character note is refused; maker-checker approval; nobody approves their own work |
| QueueTest | 5 | Each tab's count equals its rows; filter by kind; search by ticket ID; empty search; a row opens its sheet with history |
| OverviewTest | 3 | All 8 numbers have a value; the three tables have rows; a "Needs attention" link opens that ticket |
| OrdersTest | 3 | "Late only" filter; courier filter; search by tracking number (QA-BUG-15) |
| UploadTest | 2 | Today's sample gives 52 rows, 40 accepted, 12 held, every rule R01–R12; Save adds the batch |
| DocumentsTest | 1 | OCR on a pending invoice; the status agrees with the comparison; the sheet is wide enough (QA-BUG-17) |
| ReconTest | 1 | Matching the courier file shows the summary and the problem lines with ticket links |
| ReportsTest | 2 | The 3 CSV downloads return a file with a header row; the audit trail can be searched |
| SystemActionsTest | 2 | SLA watch reports what it did; Reset asks first and Cancel changes nothing |
| NavigationTest | 1 × 8 | Each of the 8 sidebar links opens the right page |

![TestNG report: 31 passed](images/21-selenium-testng-report.png)

*TestNG's own report: 31 of 31 passed.* The Selenium suite found QA-BUG-14, the Approve button on the team lead's own
work.

#### The screenshots on this page are Selenium too

A separate Selenium script, `ProofTour.java`, uses the same page objects. It resets the demo, then walks through
every flow: the agent resolves a big ticket, the team lead approves it, a seller file is checked and saved, invoices
are read, the courier file is matched. After each step it saves a picture.

For this page it also cuts out single cards and side sheets. It finds the element on the page, makes the window tall
enough to show all of it, and asks Chrome's DevTools screenshot command for just that rectangle. That is why the
pictures here show one widget, not the whole dashboard.

Cutting the invoice sheet out on its own showed a bug the full-page pictures had hidden.

**QA-BUG-17: side sheets stuck at 384 px**

- **What I saw:** the "Invoice says (OCR)" column ran off the edge of the sheet.
- **Cause:** the sheet component's default width rule was more specific than the wider width the screens asked for,
  so it always won. All three side sheets were affected.
- **Fix:** the screens now set their width with the same kind of rule, so it replaces the default.
- **Guard:** the Documents test now checks the sheet is at least 600 px wide and the table fits. I ran it on the old
  build first: it failed with "Document sheet width: 384". On the fixed build it passes.

### 5. Code Tests and Data Checks

**63 Vitest tests** check the rules in the code directly: the 12 file rules, the ticket life cycle, maker-checker
(₹10,000 and ₹9,999.99), reconciliation, the Indian date at 3:30 am. **8 SQL integrity checks** run on the same
database as the screenshots, for example "no ticket approved by the person who resolved it" and "no COD payment below
zero". All 8 return zero.

---

## THE RESULT

### 01. Every Test Passing

1. **97 of 97 test cases** passed, each linked to a requirement.
2. **292 of 292 API checks** passed in Postman / Newman, over 73 requests.
3. **31 of 31 Selenium tests** passed in Chrome.
4. **63 of 63 Vitest tests** passed.
5. **8 of 8 SQL integrity checks** found zero problems.

### 02. 17 Bugs Found and Fixed

Nine were found while building, and eight by testing: the API suite, the Selenium suite, manual runs and the
screenshot script. Every report has the steps, what should happen, what happened, the cause, the fix and the test
that now guards it. Five of them are described above.

> A passing test is only useful if it would fail on the bug. So for several fixes I put the old code back and
> watched the new test fail.

- [Bug reports](../qa/bug-reports.md): 17 bugs, steps, cause, fix
- [Test cases](../qa/test-cases.csv): 97 cases with how each was run
- [Postman suite](../qa/postman/): 73 requests, Newman report
- [Selenium suite](../qa/selenium/): Java, TestNG, Page Object Model
- [SOP and flows](../process/sop.md): the process, written down
- [All screenshots](../proof/): taken by Selenium and scripts

What it does not do: the data is simulated, there is no login (a switcher picks the role; the server enforces what
each role may do), and it stores everything in one SQLite file. A real team would need a server database, real
accounts and a link to the courier's system.

## — RETROSPECTIVE: Rules, Tests, Small Things.

- **Write the Rule Down Exactly.** ₹10,000 *or more*, not *above*. The Indian date, not the server's date. Many of
  the bugs were a rule that was only half written down. Writing it exactly matters as much as the code.
- **A Test Must Be Able to Fail.** For the negative-COD bug and the sheet-width bug, I ran the new test against the
  old code first and watched it fail. A test that passes on broken code proves nothing.
- **Look Closely.** The sheet-width bug was in every full-page screenshot, but nobody could see it until one widget
  was shown on its own. A button that can never work and a search box that doesn't search what it says were the
  same kind of thing: nothing crashed, but a user would notice.

**…and what I would do next:**

- Read the courier's tracking status automatically instead of from a file.
- Email the open-tickets report at the start of each shift.
- Track how long each kind of ticket takes to close, to see which problem costs the team the most time.

---

**Mahima Mira** · Operations · Process · QA

All orders, people and money in this project are simulated. No real customer data. Everything here can be checked in
[`web/`](../web/), [`proof/`](../proof/), [`qa/`](../qa/) and [`sql/`](../sql/).
