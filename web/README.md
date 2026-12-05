# Last Mile Ops Desk: web app

![CI](https://github.com/Mahimamira/last-mile-ops-desk/actions/workflows/ci.yml/badge.svg)
The app itself. For what it does, the proof and the tests, see the [project README](../README.md).

```bash
npm install
npm run dev     # http://localhost:3000, creates and seeds data/ops-desk.db on first start
npm test        # Vitest: rules, ticket life cycle, reconciliation
npm run build   # production build
```

Needs Node.js 22.5 or newer (`node:sqlite`). Set `OPS_DB_PATH` to use another database file, for example a
throw-away one for the Postman and Selenium suites, which reset the data.

| Folder            | What is in it                                                                                                                                                                                       |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/app/`        | Pages (overview, queue, orders, upload, documents, reconciliation, insights, reports) and the API routes in `src/app/api/`                                                                          |
| `src/lib/`        | The rules: `validation.ts` (12 file rules), `tickets.ts` (life cycle, maker-checker), `recon.ts` (COD matching), `documents.ts` (OCR check), `seed.ts` (demo data), `reference.ts` (limits and TAT) |
| `src/components/` | shadcn/ui components and the desk's own views                                                                                                                                                       |
| `tests/`          | Vitest tests                                                                                                                                                                                        |
| `data/`           | `orders_2025.csv` (simulated 2025 history); the SQLite database is created here                                                                                                                     |

All data is simulated.
