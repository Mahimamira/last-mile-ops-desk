# API test suite – Postman + Newman

Automated API tests for **Last Mile Ops Desk** (the order back-office demo; all data simulated).
73 requests in 11 folders, 292 assertions. Every test is named `TC-API-0xx`. Each one checks the status code,
the response shape and the business rule behind the endpoint.

| File | What it is |
|---|---|
| `LastMileOpsDesk.postman_collection.json` | The collection (Postman v2.1). Import it into Postman or run it with Newman. |
| `local.postman_environment.json` | Environment: `baseUrl = http://localhost:3221` |
| `fixtures/stale-orders.csv` | 3-row seller file used for the multipart upload tests |
| `build-collection.mjs` | Source of the collection: the test scripts written as plain JavaScript. Run `node qa/postman/build-collection.mjs` to regenerate the JSON. |
| `newman-report.html` | HTML report (htmlextra) from the last run |
| `newman-junit.xml` | JUnit XML from the last run (for CI) |

## What the suite covers

| Folder | Requests | Assertions | Business rules checked |
|---|---:|---:|---|
| 00 Setup | 2 | 7 | `POST /api/system/reset` re-seeds the database so every run starts from the same state; health shows every table loaded |
| 01 Health & metrics | 4 | 18 | KPI sections present; 14-day trend; 5 couriers and 3 agents; KPIs consistent (on-time ≤ delivered, overdue ≤ open); 2025 view total = `history_orders`; the SLA watch is idempotent (second run creates nothing) |
| 02 Orders | 6 | 23 | Newest-first sort; status + courier filters; **no COD order above ₹50,000** (regression for bug #5); order detail; 404 for an unknown order; 400 for an invalid filter |
| 03 Tickets – life cycle | 7 | 27 | Assign → start → resolve for a ticket below ₹10,000 goes straight to **Resolved**; the audit history has every step in order; escalate sets **P1**; an Escalated ticket can be restarted and the actor becomes the owner |
| 04 Tickets – maker-checker | 13 | 45 | `needs_approval = 1` **exactly when amount ≥ ₹10,000** (checked on every ticket); resolving a ₹10,000+ ticket gives **Pending approval**; an agent approving gives **403**; a reject note under 10 characters gives **400**; reject sends the ticket back to In progress with the reason; approval by the checker closes it; **the checker approving her own submission gives 403** |
| 05 Tickets – negative | 10 | 30 | 404 unknown ticket; 400 unknown action (zod `issues[]`); 400 for a **5-character note**; 400 for a reason code from another ticket type; 403 when someone other than the owner resolves; **409 when starting an In progress ticket**; 409 when resolving an Open ticket; 409 when escalating a Resolved ticket; 409 when approving a ticket that is not Pending approval; unknown role or name headers do not give extra rights |
| 06 Seller file (batches) | 9 | 67 | The sample has 52 rows (40 good + 1 bad per rule); a **dry run saves nothing** (table counts unchanged); **R01–R12 each appear in `byRule`**; commit returns **201 and exactly one VALIDATION ticket per held row** (rule = first error of the row); re-sending the file flags every row as an R02 duplicate; multipart upload; 400 for an empty file or missing columns |
| 07 Invoice OCR | 8 | 32 | A clean invoice comes back **Verified** (all 3 checks pass) and the order moves Placed → Packed; a wrong-amount invoice comes back **Mismatch**, only the Amount check fails, and a P2 DOCUMENT ticket is raised; 415 for a non-image scan; 409 when the invoice was already checked; OCR finishes within 15 s |
| 08 COD reconciliation | 5 | 26 | Every line is classified; the fake AWB comes back as Unknown AWB; expected total adds up; re-uploading the file turns paid lines into Duplicates and **does not open duplicate RECON tickets** (regression for bug #1); 400 for an empty file |
| 09 Reports | 5 | 21 | CSV content type and attachment file name; header rows; JSON variant excludes Resolved tickets; the audit log records the checker's approval, the batch and the remittance upload; **404 for an unknown report** |
| 10 Regressions | 4 | 14 | After the fixes: assigning to a name not on the team gives **400** (QA-BUG-13); escalating makes a ticket **P1, due within 4 h** (QA-BUG-10); excess COD payments below ₹10,000 are **P3** (QA-BUG-11); a courier file with a **negative amount gives 400** (QA-BUG-16) |
| **Total** | **73** | **292** | Every request also checks **response time < 2000 ms** (OCR requests: < 15 s) |

IDs are passed from one request to the next through collection variables. The scripts pick tickets from list
responses: an Open, unassigned SLA ticket below ₹10,000 for the simple path, and Open, unassigned tickets of
₹10,000+ for the maker-checker path. The maker-checker folder first uploads a two-row seller file (COD ₹60,000, which breaks R12)
so there are always fresh high-value tickets to use. CSV bodies are downloaded from `/api/samples/...` first,
stored in a variable and sent as the raw body.

## How to run

1. Start the app on its own port with a throw-away database (from `web/`, after `next build`):

   ```bash
   OPS_DB_PATH=/tmp/postman.db npx next start -p 3221
   ```

2. From the project root:

   ```bash
   npx -y -p newman@6 -p newman-reporter-htmlextra newman run qa/postman/LastMileOpsDesk.postman_collection.json \
     -e qa/postman/local.postman_environment.json --working-dir qa/postman \
     -r cli,htmlextra,junit \
     --reporter-htmlextra-export qa/postman/newman-report.html \
     --reporter-junit-export qa/postman/newman-junit.xml
   ```

   `--working-dir qa/postman` lets Newman find `fixtures/stale-orders.csv` for the multipart tests.
   The run takes about 3 seconds. The first request re-seeds the database, so you can run it again and again.

In Postman: import the collection and the environment, choose the environment, and run the collection in order with the Collection Runner.
For the two multipart requests (TC-API-049, TC-API-058), pick `fixtures/stale-orders.csv` as the file.

## Last run

Newman 6.2.3, run on 5 Dec 2026 at 04:36 IST against `next start` on port 3222 (`--env-var baseUrl=http://localhost:3222`; the collection resets the database first), after the fixes below:

```
┌─────────────────────────┬───────────────────┬──────────────────┐
│                         │          executed │           failed │
├─────────────────────────┼───────────────────┼──────────────────┤
│              iterations │                 1 │                0 │
├─────────────────────────┼───────────────────┼──────────────────┤
│                requests │                74 │                0 │
├─────────────────────────┼───────────────────┼──────────────────┤
│            test-scripts │               146 │                0 │
├─────────────────────────┼───────────────────┼──────────────────┤
│      prerequest-scripts │                 2 │                0 │
├─────────────────────────┼───────────────────┼──────────────────┤
│              assertions │               292 │                0 │
├─────────────────────────┴───────────────────┴──────────────────┤
│ total run duration: 2.3s                                       │
├────────────────────────────────────────────────────────────────┤
│ total data received: 529.78kB (approx)                         │
├────────────────────────────────────────────────────────────────┤
│ average response time: 19ms [min: 1ms, max: 551ms, s.d.: 88ms] │
└────────────────────────────────────────────────────────────────┘
```

Newman reports 74 requests because the dry-run test (TC-API-044) makes one extra `pm.sendRequest` call to `/api/health`
to record the table counts before the dry run.

**Result: 292 of 292 assertions passed** (5 Dec 2026, 04:36 IST). The first run (04:03 IST, before the fixes) passed 277 of 278; the one
failure was the real bug API-BUG-01 below.

## Bugs found by this suite

### API-BUG-01 (fixed, logged as QA-BUG-12): sample remittance file uses the UTC date, but its file name uses the IST date

- **Request:** `GET /api/samples/remittance.csv` between 00:00 and 05:30 IST (run at 04:03 IST on 5 Dec 2026)
- **Expected:** every line's `remittance_date` (and the date inside the UTR) is the IST day, the same day as the file name `cod_remittance_2026-12-05.csv`
- **Actual:** the file name says `2026-12-05`, but every line says `remittance_date = 2026-12-04` and `UTR20261204…`
- **Cause:** `web/src/lib/recon.ts` `sampleRemittanceCsv()` uses `ymd(now)`, which is the UTC day. The route that builds the file name uses the IST day. This is the same kind of bug as #7 in `qa/bug-log-raw.md` (R04 "future date" at night).
- **Fix:** the file now uses the IST day on every line. **Test:** TC-API-060 passed at 04:15 IST, inside the window where the bug showed.

### Fixed (logged as QA-BUG-13): a ticket could be assigned to someone who does not exist

- **Request:** `PATCH /api/tickets/{id}` `{"action":"assign","owner":"Nobody Here"}`
- **Actual:** 200. The owner is stored as "Nobody Here". After that, no agent can resolve the ticket ("Only the owner (Nobody Here) can resolve this ticket"). Only the checker can.
- **Decision and fix:** the owner must be one of the agents or the checker; anything else is 400. **Test:** TC-API-070.
