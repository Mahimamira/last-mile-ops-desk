# Last Mile Ops Desk

A back-office tool for the delivery side of an Indian online seller. It finds the problems an operations team
deals with every day (bad rows in the seller's order file, late deliveries, wrong invoices on cash-on-delivery
orders, and COD cash the courier did not pay back) and puts each one in a single work queue with an owner, a
deadline and a record of who did what.

**All orders, people and money in this project are simulated. There is no real customer data.**

![Overview](proof/screenshots/01-overview.png)

## Why it exists

An earlier analysis of a year of (simulated) order data, `last-mile-insights`, showed where deliveries go wrong:
27% of orders arrived late, 61.3% in the festive weeks against 15.5% in normal weeks, and India Post was late on
63.2% of its orders. Knowing that does not fix anything on a given morning. This desk is the daily tool that acts
on those findings: it checks every file and every order, and turns each problem into a ticket someone has to close.

## What it does

| Area                   | What happens                                                                                                                                                                                                                                                                                      | Picture                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Seller order file      | Each row is checked against 12 rules (missing field, duplicate ID, bad date, pincode not in the city, COD over ₹50,000 …). Safe fixes are made automatically ("Calcutta" → Kolkata, "05-Dec-2026" → 2026-12-05). Bad rows become tickets. You check first; nothing is saved until you click Save. | [10](proof/screenshots/10-seller-file-checked.png), [12](proof/screenshots/12-queue-bad-row-tickets.png)                     |
| Delivery promise (SLA) | Each order is promised in 5 days (metro) or 7 days (tier-2). Orders due within 24 hours get an "at risk" ticket; orders past the promise get a "breached" ticket.                                                                                                                                 | [03](proof/screenshots/03-ticket-sheet-overdue.png)                                                                          |
| Work queue             | One table for every ticket. P1 must be closed in 4 hours, P2 in 24, P3 in 48. Closing a ticket needs a reason code and a real note.                                                                                                                                                               | [02](proof/screenshots/02-work-queue.png)                                                                                    |
| Maker-checker          | Anything worth ₹10,000 or more goes to the team lead for approval. Nobody can approve their own work.                                                                                                                                                                                             | [04](proof/screenshots/04-maker-pending-approval-agent-view.png) → [07b](proof/screenshots/07b-checker-approved-history.png) |
| Invoice check (OCR)    | COD orders above ₹3,000 are held until the seller's invoice is read by OCR and compared with the order (reference, name, amount).                                                                                                                                                                 | [13](proof/screenshots/13-ocr-verified.png), [14](proof/screenshots/14-ocr-mismatch.png)                                     |
| COD reconciliation     | The courier's payment file is matched line by line against delivered COD orders: matched, short paid, paid too much, not paid, unknown parcel. Every gap is a ticket.                                                                                                                             | [16](proof/screenshots/16-cod-reconciliation.png)                                                                            |
| Reports and audit      | Open tickets, courier scorecard and the full audit trail as CSV. Every action is logged with who and when.                                                                                                                                                                                        | [18](proof/screenshots/18-reports-and-audit.png)                                                                             |
| 2025 insights          | The analysis the desk was built on, with the SQL behind each number.                                                                                                                                                                                                                              | [17](proof/screenshots/17-insights-2025.png)                                                                                 |

## Proof

| What                                                                                                         | Result                                  | Where                                                      |
| ------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ---------------------------------------------------------- |
| Test cases (manual and automated, each with how it was checked)                                              | 97 written, 97 pass                     | [`qa/test-cases.csv`](qa/test-cases.csv)                   |
| API tests, Postman + Newman                                                                                  | 73 requests, 292 of 292 assertions pass | [`qa/postman/`](qa/postman/)                               |
| UI tests, Selenium + Java + TestNG (Page Object Model)                                                       | 31 of 31 pass                           | [`qa/selenium/`](qa/selenium/)                             |
| Unit and flow tests, Vitest                                                                                  | 63 of 63 pass                           | [`proof/test-runs/vitest.txt`](proof/test-runs/vitest.txt) |
| Bugs found while building and testing, each with steps, cause, fix and the test that now guards it           | 17, all fixed                           | [`qa/bug-reports.md`](qa/bug-reports.md)                   |
| SQL for the daily MIS, including 8 data-integrity checks                                                     | 15 queries, all checks 0                | [`sql/`](sql/)                                             |
| Process documents: SOP, SLA/TAT definitions, flow diagrams                                                   | –                                       | [`process/`](process/)                                     |
| Screenshots taken by Selenium: 20 full screens and 31 close-ups of single widgets, plus 3 test-report images | 54                                      | [`proof/`](proof/)                                         |

Test plan, scenarios and the traceability matrix are in [`qa/`](qa/). The case study is a one-page website:
[`case-study/index.html`](case-study/index.html) (the same text for GitHub: [`case-study/README.md`](case-study/README.md)).

## How it's built and shipped

Every change goes through an automatic pipeline before it reaches the live site.

```mermaid
flowchart LR
  A[Pull request] --> B[Lint, 63 unit tests, build]
  B --> C[292 Postman assertions]
  B --> D[31 Selenium tests]
  B --> E[Docker image built and health-checked]
  C & D & E -->|all green| F[Merge to main]
  F --> G[Deploy: Vercel and Render]
  G --> H[Uptime check every 30 minutes]
```

| Piece                | What it does                                                                                     | Where                                                                           |
| -------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------- | --- | --------------------------------------- |
| Docker               | Multi-stage image, runs as a non-root user, with a built-in health check. Data kept in a volume. | [`web/Dockerfile`](web/Dockerfile), [`docker-compose.yml`](docker-compose.yml)  |
| CI (GitHub Actions)  | Runs every test on every pull request; `main` can't be merged unless all pass                    | [`.github/workflows/ci.yml`](.github/workflows/ci.yml)                          |
| CD                   | Vercel deploys main; Render deploys the Docker image only after CI passes                        | Live: https://last-mile-ops-desk-h6nl1f5qz-mahimas-projects-1fbc86ad.vercel.app |     | https://last-mile-ops-desk.onrender.com |
| Monitoring           | Health check of both sites every 30 minutes, with an email on failure                            | [`.github/workflows/uptime.yml`](.github/workflows/uptime.yml)                  |
| Runbook and incident | How to deploy, roll back and recover, plus a postmortem of a practice incident                   | [`devops/`](devops/)                                                            |

**Run with Docker:** `docker compose up --build`, then open http://localhost:3000.

**Honest limits:** both live sites use free plans. The Render site sleeps after 15 minutes without visitors
(the first visit takes about a minute). On both sites the demo data resets from time to time; the app re-creates
it by itself.

## Run it

Needs Node.js 22.13 or newer (the app uses Node's built-in SQLite, which needs no flag from 22.13 on).

```bash
cd web && npm install && npm run dev
```

Open http://localhost:3000. The database is created and filled with demo data on first start
(`web/data/ops-desk.db`). "Reset demo" in the header, or `POST /api/system/reset`, starts it again from scratch.
Switch between the agent and the team lead at the bottom left.

Tests:

```bash
cd web && npm test
```

```bash
cd web && npm run build && npx next start -p 3221
```

```bash
npx -y -p newman@6 -p newman-reporter-htmlextra newman run qa/postman/LastMileOpsDesk.postman_collection.json -e qa/postman/local.postman_environment.json --working-dir qa/postman -r cli,htmlextra
```

```bash
cd qa/selenium && mvn -q clean test -DbaseUrl=http://localhost:3221
```

Selenium needs Java 21, Maven and Chrome. Both suites reset the database first, so run them against a test
server, not one you are using.

## Folder map

| Folder        | What is in it                                                                                                                       |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `web/`        | The app: Next.js (App Router, TypeScript), shadcn/ui dashboard layout, SQLite through `node:sqlite`, Tesseract.js for OCR, Recharts |
| `qa/`         | Test plan, scenarios, test cases, traceability matrix, bug reports, Jira import file, Postman and Selenium suites                   |
| `process/`    | SOP, SLA and TAT definitions, process flow diagrams                                                                                 |
| `sql/`        | MIS queries and their results                                                                                                       |
| `proof/`      | Screenshots and test run outputs                                                                                                    |
| `case-study/` | One-page case study                                                                                                                 |

## Limits, stated plainly

- Demo data only. The generator makes orders relative to today, so the queue always looks current.
- No login. A role switcher picks who you are acting as; the server still enforces the rules for that role.
- One SQLite file. Fine for a demo and for one team; a real deployment would use a server database.
- The couriers, seller and people are made up. The rules (SLA days, COD limit, approval limit) are reasonable
  choices for the demo, not taken from a real company.

By Mahima Mira.
