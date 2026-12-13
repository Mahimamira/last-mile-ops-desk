# Test plan: Last Mile Ops Desk

| | |
|---|---|
| Product | Last Mile Ops Desk (web app + JSON API), version 1.0 |
| Prepared by | Mahima R |
| Date | 5 Dec 2026 |
| Status | Executed. Results in `test-cases.csv`, `bug-reports.md`, `postman/`, `selenium/` |

## 1. What is being tested

An order back-office for one online seller (Kaveri Retail, simulated). It does six jobs:

1. Checks the seller's daily order file against 12 rules and turns bad rows into tickets.
2. Watches every open order against its delivery promise (SLA) and raises tickets when it is at risk or late.
3. Gives the team one work queue, with owners, deadlines (TAT) and a fixed life cycle.
4. Makes a second person approve any fix worth ₹10,000 or more (maker-checker).
5. Reads seller invoices with OCR and compares them with the order.
6. Matches the courier's COD payment file with delivered COD orders and flags every gap.

Plus: an Overview dashboard, an Orders search, 2025 Insights, CSV reports and an audit trail.

## 2. In scope / out of scope

**In scope:** all 8 screens, all 16 API routes, the business rules in `web/src/lib/` (validation,
tickets, SLA watch, OCR comparison, reconciliation), data shown on screen vs data in the database.

**Out of scope:** login and passwords (the demo has a role switcher instead of accounts), load
testing beyond a basic response-time check, browsers other than Chrome, real courier or payment
integrations (none exist; all data is simulated).

## 3. Approach

| Level | What | Tool | Where |
|---|---|---|---|
| Unit | Each of the 12 validation rules, auto-fixes, CSV and money parsing | Vitest | `web/tests/validation.test.ts` |
| Integration | Seed, SLA watch, ticket life cycle, maker-checker, batch upload, reconciliation, OCR, metrics against a real SQLite file | Vitest | `web/tests/flow.test.ts` |
| API | Every endpoint: status codes, response shape, business rules, error messages | Postman + Newman | `qa/postman/` |
| UI (E2E) | Main user journeys in a real browser | Selenium WebDriver + TestNG (Java), Page Object Model | `qa/selenium/` |
| Manual / exploratory | Look and feel, wording, edge cases found while using the app | Chrome | this folder |

Test design techniques used:

- **Equivalence partitioning and boundary values:** quantity 0 / 1 / 20 / 21, COD exactly ₹50,000 vs ₹50,001,
  approval at ₹9,999 vs ₹10,000, note of 9 vs 10 characters, invoice check at ₹3,000 vs ₹3,001.
- **State transition testing:** ticket life cycle Open → In progress → (Pending approval) → Resolved, plus
  every illegal jump (resolve before start, start a resolved ticket, approve something not pending).
- **Decision table:** reconciliation outcome by (AWB known?, COD order?, already paid?, amount difference).
- **Error guessing:** dates around midnight IST, duplicate uploads, the same file uploaded twice, empty file,
  header-only file, image that is not PNG/JPG.

## 4. Environment

| Item | Value |
|---|---|
| OS | Windows 11 Home |
| Browser | Google Chrome (current), headless for Selenium, window 1440 × 900 |
| App | Next.js 16 dev server on port 3210; production build (`next start`) on 3221 (API suite) and 3222 (UI suite) |
| Data | SQLite file, freshly seeded before every suite run (`POST /api/system/reset`) |
| Java / Maven | Java 25 (code compiled for Java 21), Maven 3.9.16, Selenium 4.54, TestNG 7.12 |
| Node | Node 24, Vitest, Newman 6 |

The environment above is the Windows setup. The results recorded on 5 Dec 2026 were run on macOS. On Windows,
part of the Selenium suite was re-run on 13 Dec 2026 and passed; the Postman and Vitest suites have not been
re-run there yet.

Each suite gets its own database file, so one suite cannot change the data another suite is checking.

## 5. Entry and exit criteria

**Start testing when:** the app builds without errors (`next build`), the database seeds, and every page returns HTTP 200.

**Stop / sign off when:**
- every High priority test case has been run and passes,
- no open bug of severity Critical or Major,
- every bug found has a report with steps, root cause, fix and a regression test.

## 6. Risks and how they are handled

| Risk | Handling |
|---|---|
| Time-based rules (SLA, TAT, "today") change with the clock | Seed is generated relative to the current time; unit tests use a fixed clock; one test runs at 03:30 IST on purpose (bug QA-BUG-07). |
| OCR is slow and can misread | OCR tests allow 20 s; comparison is tolerant to OCR noise (spaces, "Rs." vs "₹"); confidence is shown on screen. |
| Tests changing shared data | Separate database per suite; reset before each run. |
| UI library (Radix) renders menus in portals | Page objects wait for the option to be visible before clicking. |

## 7. Deliverables

| File | What it is |
|---|---|
| `test-plan.md` | this document |
| `test-scenarios.md` | the end-to-end scenarios, written from the user's point of view |
| `test-cases.csv` | every test case with steps, data, expected result, requirement, status |
| `traceability-matrix.md` | requirement → test cases → automation |
| `bug-reports.md` | bugs found while building and testing, with root cause and fix |
| `jira-import.csv` | the same bugs and the user stories, ready to import into Jira |
| `postman/` | API collection, environment, Newman HTML report |
| `selenium/` | Java Selenium + TestNG project, HTML report, screenshots |

## 8. Order of work

1. Write the requirements and the 12 rules down; write unit tests for the rules first.
2. Integration tests for tickets, SLA, reconciliation and OCR against a real database.
3. Manual testing of every screen while building it; log every bug found.
4. API suite (Postman) and UI suite (Selenium) against a production build.
5. Fix bugs, add a regression test for each, re-run everything, sign off.
