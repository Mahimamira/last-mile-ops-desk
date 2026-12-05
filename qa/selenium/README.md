# Selenium UI tests: Last Mile Ops Desk

Browser tests for the Last Mile Ops Desk web app (an order back-office for an Indian online seller; all data
is simulated). They click through the real UI in headless Chrome and check what a user would see.

**Stack:** Java 21, Selenium 4.54, TestNG 7.12, Maven (Surefire 3.5.6), Page Object Model, headless Chrome 1440x900.

**Latest result:** 31 of 31 passed, 0 failed, 0 skipped (5 Dec 2026, 14:50 IST). 24 test methods; the sidebar
test runs once for each of the 8 links (23 + 8 = 31). About 70 s for `mvn clean test`, including starting Chrome 31 times. The
earlier 30-test version was run 3 times in a row with the same result.

## How to run

1. Start the app on its own port with its own database (from `web/`, using the existing build):

   ```bash
   OPS_DB_PATH=/tmp/selenium.db npx next start -p 3222
   ```

2. Run the suite (from `qa/selenium/`):

   ```bash
   export JAVA_HOME=/opt/homebrew/opt/openjdk@21   # any JDK 21+
   mvn clean test                                  # or: mvn test -DbaseUrl=http://localhost:3000
   ```

You don't need to install a chromedriver. Selenium Manager (built into Selenium 4) finds the driver that matches
your installed Chrome and downloads it if needed. You don't need to prepare any data either. `@BeforeSuite` calls
`POST /api/system/reset`, so every run starts from the same fresh demo data.

## What you get after a run

| Proof | Where |
|---|---|
| A screenshot at the end of every test (`_FAILED` added if it failed) | `screenshots/<TestClass>_<test>.png` |
| Extra screenshots at key steps (e.g. "pending approval as agent", "checker sees Approve", "OCR result") | `screenshots/<TestClass>_<test>__<step>.png` |
| TestNG emailable report (one HTML page) | `report/emailable-report.html` |
| Full TestNG report (open `index.html`) and the raw XML results | `report/` |

The screenshots folder is emptied at the start of each run, so it only ever shows the latest run.

## Project layout

```
qa/selenium
├── pom.xml                     selenium-java, testng; surefire runs testng.xml
├── testng.xml                  the suite: test classes in a fixed order, one at a time
└── src/test/java/desk
    ├── base/BaseTest.java      reset data once, fresh Chrome per test, screenshots, HTTP client
    ├── pages/                  page objects (one class per screen or widget)
    │   ├── BasePage.java       data-testid locator, explicit waits, hydration-safe click, toasts, Radix selects
    │   ├── DataTable.java      the shared table: search, "N rows", read all pages
    │   ├── SidebarNav.java  SiteHeader.java  RoleSwitcher.java
    │   ├── OverviewPage.java  QueuePage.java  TicketSheet.java  OrdersPage.java
    │   └── UploadPage.java  DocumentsPage.java  ReconPage.java  ReportsPage.java
    └── tests/                  test classes (only assertions and the user's steps, no locators)
```

## Design decisions (and why)

- **Page Object Model.** Tests describe what the user does, for example
  `queue.openTicket(id).prepareForResolve(ME)`. All locators live in `pages/`. If the UI changes, only the page
  object changes.
- **One locator strategy.** Every important element in the app has a `data-testid`, and the suite finds elements
  with `By.cssSelector("[data-testid='...']")` (`BasePage.testId`). These ids don't change when the styling or text
  does. Rows and cells are read inside a known `data-testid` root.
- **Only explicit waits.** No `Thread.sleep` and no implicit wait. Every wait checks a real condition: a status badge
  shows "Resolved", the "N rows" label changes, a toast with a given text appears, or the URL changes.
- **Hydration-safe clicks.** Next.js shows server-rendered HTML first and React attaches the click handlers a moment
  later. A click before that does nothing. `BasePage.click` waits until React has attached its props to the element
  and then scrolls it to the middle of the screen, because the sticky header covered elements at the top (a real
  flaky failure found on the first run).
- **Independent tests.** Each test gets a new browser, so cookies are fresh and the role is always the agent at the
  start. No ticket id is hard-coded. Each test reads the queue table and picks a ticket that fits, for example
  "Open, unassigned, worth at most ₹9,999". The data is reset once per suite, and the only test that regenerates
  data (Reset demo) runs last.
- **Data-driven test.** The sidebar test uses a TestNG `@DataProvider` with 8 rows: link, expected URL and expected
  title.
- **Radix UI.** Selects, tabs and menus open on a normal `click()`. Their options render in a portal at document
  level (`[role='option']`). Sheets and dialogs are `[role='dialog']`. Toasts are sonner `[data-sonner-toast]`.
- **Downloads are checked over HTTP.** A headless browser download is hard to assert, so the Reports test reads
  each link's `href` from the page and fetches it with Java's `HttpClient`. It checks status 200, a CSV content
  type and a header row.

## What each test class covers

| Class | Tests | What is checked |
|---|---|---|
| `NavigationTest` | 1 x 8 links | Each sidebar link changes the URL, shows the right header title and highlights the link. |
| `OverviewTest` | 3 | All 8 KPI cards show a number; the three tables have rows; a "Needs attention" ticket link opens that ticket in the queue. |
| `QueueTest` | 5 | For all 6 tabs, the count on the tab equals the table rows and each row belongs to that tab (Mine = Mahima R, Resolved = Resolved, Overdue = "overdue", ...). The kind filter shows only that kind. Search narrows to one ticket. A search with no match shows the empty state. Clicking a row opens the sheet with details, resolution and history, and Escape closes it. |
| `TicketLifecycleTest` | 4 | Full life cycle of a ticket under ₹10,000: assign, start, resolve with reason and note, Resolved (with history). A 9-character note gives an error toast and the status stays In progress (boundary: minimum is 10). **Maker-checker:** the agent resolves a ₹10,000+ ticket, it goes to Pending approval, the agent sees no Approve button, the test switches role with the UI role switcher, and the checker approves it: Resolved, "Approved by" = checker. A checker who resolved a ticket herself gets no Approve button and a note saying another checker must approve it. |
| `OrdersTest` | 2 | "Late only" shows fewer rows, every one marked late, and turning it off brings back all rows. The courier filter shows only that courier. |
| `UploadTest` | 2 | Today's sample: 52 rows, 40 accepted, 12 held, auto-fixes > 0, rules R01–R12 each listed, 52 rows in the row table, and the dry run saves nothing. Save: success alert (40 added, 12 tickets), success toast, and a new row in "Files uploaded so far". |
| `DocumentsTest` | 1 | Open a Pending invoice; the image loads. Run OCR: a 3-field comparison appears. If all 3 fields match, the status is Verified; if any differs, it is Mismatch and a ticket is raised. |
| `ReconTest` | 1 | Use the sample remittance and match it: a new run is created and listed, 4 summary cards show values, "Only problems" lists no Matched line, problem lines link to tickets, and a ticket link opens the COD-gap ticket in the queue. |
| `ReportsTest` | 2 | 3 download links (open-tickets, couriers, audit) each return a real CSV. The audit trail has rows, and searching `ticket.created` shows only that action. |
| `SystemActionsTest` | 2 | "Run SLA watch" shows a toast with the counts. "Reset demo" opens a confirm dialog; Cancel closes it without resetting; Reset shows the "Demo data reset" toast. |

## Result of the last run

| Class | Test | Result | Time |
|---|---|---|---|
| NavigationTest | sidebarLinkOpensRightPage (overview) | PASS | 0.3 s |
| NavigationTest | sidebarLinkOpensRightPage (queue) | PASS | 0.2 s |
| NavigationTest | sidebarLinkOpensRightPage (orders) | PASS | 0.3 s |
| NavigationTest | sidebarLinkOpensRightPage (upload) | PASS | 0.4 s |
| NavigationTest | sidebarLinkOpensRightPage (documents) | PASS | 0.4 s |
| NavigationTest | sidebarLinkOpensRightPage (reconciliation) | PASS | 0.4 s |
| NavigationTest | sidebarLinkOpensRightPage (insights) | PASS | 0.2 s |
| NavigationTest | sidebarLinkOpensRightPage (reports) | PASS | 0.4 s |
| OverviewTest | showsEightKpiCardsWithValues | PASS | 0.4 s |
| OverviewTest | showsAttentionCourierAndTeamTables | PASS | 0.3 s |
| OverviewTest | attentionTicketLinkOpensTicketSheet | PASS | 1.0 s |
| QueueTest | tabsFilterTicketsAndCountsMatchRows | PASS | 4.2 s |
| QueueTest | kindFilterShowsOnlyThatKind | PASS | 2.1 s |
| QueueTest | searchNarrowsTableToOneTicket | PASS | 0.4 s |
| QueueTest | searchWithNoMatchShowsEmptyState | PASS | 0.3 s |
| QueueTest | openTicketShowsDetailAndHistory | PASS | 1.0 s |
| TicketLifecycleTest | lowValueTicketFullLifeCycle | PASS | 4.4 s |
| TicketLifecycleTest | resolveWithTooShortNoteIsRejected | PASS | 3.3 s |
| TicketLifecycleTest | highValueTicketNeedsCheckerApproval | PASS | 4.9 s |
| TicketLifecycleTest | checkerCannotApproveOwnResolution | PASS | 4.4 s |
| OrdersTest | lateOnlyFilterShowsOnlyLateOrders | PASS | 0.9 s |
| OrdersTest | courierFilterShowsOnlyThatCourier | PASS | 0.9 s |
| OrdersTest | searchByAwbFindsTheOrder | PASS | 0.4 s |
| UploadTest | checkSampleFileShowsRuleReport | PASS | 1.4 s |
| UploadTest | saveSampleFileCreatesBatch | PASS | 1.9 s |
| DocumentsTest | runOcrOnPendingInvoice | PASS | 2.3 s |
| ReconTest | matchSampleRemittanceShowsGapsAndTickets | PASS | 1.8 s |
| ReportsTest | threeDownloadLinksReturnCsv | PASS | 0.8 s |
| ReportsTest | auditTrailHasRowsAndSearchWorks | PASS | 0.8 s |
| SystemActionsTest | runSlaWatchShowsToast | PASS | 0.8 s |
| SystemActionsTest | resetDemoDialogCancelThenConfirm | PASS | 3.2 s |
| **Total** | **31 runs (22 methods)** | **31 passed, 0 failed, 0 skipped** | **about 70 s** |

Times are for the test body only. Starting and closing Chrome adds about 1 s per test.

## Problems found while building the suite

- **Test-side (fixed in the suite):** clicks on the queue tabs failed after the page had scrolled, because the
  sticky header covered the tab. Fixed by scrolling the element to the centre before every click.
- **Test-side (fixed in the suite):** Java's `HttpClient` first tries an HTTP/2 upgrade, and the Next.js server
  closed the connection. Fixed by forcing HTTP/1.1 in `BaseTest.HTTP`.
- **Tooling:** Surefire 3.6+ runs TestNG on the JUnit Platform and no longer reads `testng.xml`. The pom pins
  Surefire 3.5.6.
- **Bug found by this suite (fixed, QA-BUG-14):** a checker saw an Approve button on a ticket she resolved herself.
  The server refused the click ("You cannot approve your own resolution"), but the screen offered an action that could
  never work. The button is now hidden for the submitter and a note explains why. `checkerCannotApproveOwnResolution`
  now checks that the button is absent and the note is shown (re-run 5 Dec 2026, 04:15 IST on the fixed build: 30 of 30 passed).
- **Bug found by a manual check, guarded here (fixed, QA-BUG-15):** the Orders search box says "Search order,
  customer, city or AWB", but typing an AWB or a city showed "Nothing here." The search only looked at the
  visible columns, and AWB and city are not columns. The table now also searches order ID, customer, city, AWB and
  pincode. `searchByAwbFindsTheOrder` takes a real AWB from the API and checks that the search finds its order
  (5 Dec 2026, 04:30 IST: 31 of 31 passed).
