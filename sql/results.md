# SQL results

Run on 05 Dec 2026, 15:01 IST against a snapshot of the database the screenshots in `proof/screenshots/` were taken from.
All data is simulated. Queries: [`queries.sql`](queries.sql). Re-run with `python3 sql/run_queries.py`.

## q01_open_work_by_type

**How much work is open right now, by problem type and priority?**

```sql
SELECT type,
       SUM(priority = 'P1') AS p1,
       SUM(priority = 'P2') AS p2,
       SUM(priority = 'P3') AS p3,
       COUNT(*)             AS total_open,
       SUM(julianday(due_at) < julianday('now')) AS overdue
FROM tickets
WHERE status <> 'Resolved'
GROUP BY type
ORDER BY total_open DESC;
```

| type | p1 | p2 | p3 | total_open | overdue |
|---|---|---|---|---|---|
| SLA | 9 | 12 | 0 | 21 | 9 |
| VALIDATION | 1 | 14 | 0 | 15 | 3 |
| RECON | 1 | 10 | 1 | 12 | 3 |
| DOCUMENT | 0 | 1 | 0 | 1 | 0 |

## q02_overdue_tickets

**Which tickets have missed their TAT deadline, and by how long?**

```sql
SELECT id, type, priority, status, COALESCE(owner, '(unassigned)') AS owner,
       strftime('%d-%m %H:%M', due_at, '+5 hours', '+30 minutes') AS due_ist,
       ROUND((julianday('now') - julianday(due_at)) * 24, 1)       AS hours_overdue
FROM tickets
WHERE status <> 'Resolved' AND julianday(due_at) < julianday('now')
ORDER BY hours_overdue DESC
LIMIT 15;
```

| id | type | priority | status | owner | due_ist | hours_overdue |
|---|---|---|---|---|---|---|
| TKT-1088 | SLA | P1 | Escalated | Priya K | 02-12 21:09 | 65.9 |
| TKT-1020 | RECON | P2 | In progress | Mahima R | 03-12 11:00 | 52 |
| TKT-1022 | RECON | P2 | In progress | Priya S | 03-12 11:00 | 52 |
| TKT-1024 | RECON | P2 | Open | (unassigned) | 03-12 11:00 | 52 |
| TKT-1072 | SLA | P1 | Open | (unassigned) | 03-12 14:45 | 48.3 |
| TKT-1090 | SLA | P1 | In progress | Mahima R | 04-12 01:32 | 37.5 |
| TKT-1074 | SLA | P1 | Open | (unassigned) | 04-12 12:16 | 26.7 |
| TKT-1075 | SLA | P1 | Escalated | Priya S | 04-12 20:44 | 18.3 |
| TKT-1076 | SLA | P1 | Open | (unassigned) | 04-12 22:14 | 16.8 |
| TKT-1077 | SLA | P1 | In progress | Priya K | 05-12 05:13 | 9.8 |
| TKT-1008 | VALIDATION | P2 | Open | (unassigned) | 05-12 10:15 | 4.8 |
| TKT-1011 | VALIDATION | P2 | Open | (unassigned) | 05-12 10:15 | 4.8 |
| TKT-1014 | VALIDATION | P1 | Escalated | Mahima R | 05-12 10:15 | 4.8 |
| TKT-1071 | SLA | P1 | In progress | Priya K | 05-12 12:29 | 2.5 |
| TKT-1078 | SLA | P1 | In progress | Mahima R | 05-12 12:43 | 2.3 |

## q03_agent_scorecard_7d

**Per agent, last 7 days: tickets closed, average hours to close, and % closed within TAT (automatic closes by the System are left out).**

```sql
SELECT COALESCE(submitted_by, owner) AS person,
       COUNT(*) AS closed,
       ROUND(AVG((julianday(resolved_at) - julianday(created_at)) * 24), 1) AS avg_hours,
       ROUND(100.0 * SUM(julianday(resolved_at) <= julianday(due_at)) / COUNT(*), 1) AS pct_within_tat
FROM tickets
WHERE status = 'Resolved' AND julianday(resolved_at) >= julianday('now', '-7 days')
  AND COALESCE(submitted_by, owner) <> 'System'
GROUP BY person
ORDER BY closed DESC;
```

| person | closed | avg_hours | pct_within_tat |
|---|---|---|---|
| Priya S | 17 | 7.3 | 41.2 |
| Mahima R | 15 | 9.7 | 60 |
| Priya K | 9 | 6.7 | 66.7 |

## q04_courier_sla_30d

**Which courier keeps the delivery promise? (orders delivered in the last 30 days)**

```sql
SELECT courier,
       COUNT(*) AS delivered,
       SUM(julianday(delivered_at) <= julianday(promised_at)) AS on_time,
       ROUND(100.0 * SUM(julianday(delivered_at) <= julianday(promised_at)) / COUNT(*), 1) AS on_time_pct,
       ROUND(AVG(julianday(delivered_at) - julianday(order_date)), 1) AS avg_days_to_deliver,
       RANK() OVER (ORDER BY 1.0 * SUM(julianday(delivered_at) <= julianday(promised_at)) / COUNT(*) DESC) AS rank
FROM orders
WHERE status = 'Delivered' AND julianday(delivered_at) >= julianday('now', '-30 days')
GROUP BY courier
ORDER BY rank;
```

| courier | delivered | on_time | on_time_pct | avg_days_to_deliver | rank |
|---|---|---|---|---|---|
| BlueDart | 91 | 87 | 95.6 | 3.3 | 1 |
| Delhivery | 115 | 100 | 87 | 4.1 | 2 |
| XpressBees | 63 | 54 | 85.7 | 4.1 | 3 |
| Ecom Express | 68 | 58 | 85.3 | 4.2 | 4 |
| India Post | 39 | 18 | 46.2 | 5.6 | 5 |

## q05_late_and_still_moving

**Orders past their promise date that are still not delivered, by courier and city.**

```sql
SELECT courier, city, COUNT(*) AS late_orders,
       ROUND(MAX(julianday('now') - julianday(promised_at)), 1) AS worst_days_late,
       ROUND(SUM(amount)) AS value_inr
FROM orders
WHERE status IN ('Placed', 'Packed', 'In transit', 'Out for delivery')
  AND julianday(promised_at) < julianday('now')
GROUP BY courier, city
ORDER BY late_orders DESC, value_inr DESC
LIMIT 15;
```

| courier | city | late_orders | worst_days_late | value_inr |
|---|---|---|---|---|
| India Post | Bengaluru | 2 | 2.1 | 20,654 |
| India Post | Hyderabad | 2 | 2.9 | 628 |
| India Post | Bhubaneswar | 1 | 0.3 | 3,083 |
| India Post | Mumbai | 1 | 2.2 | 1,899 |
| Ecom Express | Bengaluru | 1 | 0.3 | 934 |
| Ecom Express | Chennai | 1 | 0.6 | 863 |
| India Post | Chennai | 1 | 1.7 | 827 |
| XpressBees | Bengaluru | 1 | 0.9 | 657 |

## q06_cod_cash_with_couriers

**COD money collected by couriers but not yet paid to us, with ageing buckets.**

```sql
WITH paid AS (
  SELECT DISTINCT order_id FROM recon_lines WHERE status IN ('Matched', 'Short paid', 'Excess paid')
)
SELECT o.courier,
       COUNT(*)                     AS orders,
       ROUND(SUM(o.amount))         AS amount_inr,
       SUM(julianday('now') - julianday(o.delivered_at) <= 3)                AS age_0_3d,
       SUM(julianday('now') - julianday(o.delivered_at) BETWEEN 3 AND 7)     AS age_3_7d,
       SUM(julianday('now') - julianday(o.delivered_at) > 7)                 AS age_over_7d
FROM orders o
LEFT JOIN paid p ON p.order_id = o.order_id
WHERE o.payment_mode = 'COD' AND o.status = 'Delivered' AND p.order_id IS NULL
GROUP BY o.courier
ORDER BY amount_inr DESC;
```

| courier | orders | amount_inr | age_0_3d | age_3_7d | age_over_7d |
|---|---|---|---|---|---|
| BlueDart | 6 | 64,471 | 6 | 0 | 0 |
| Delhivery | 9 | 56,922 | 6 | 3 | 0 |
| India Post | 3 | 24,437 | 3 | 0 | 0 |
| XpressBees | 6 | 7,218 | 6 | 0 | 0 |
| Ecom Express | 4 | 4,011 | 4 | 0 | 0 |

## q07_reconciliation_runs

**For every courier file we matched: how many lines, how many problems, and the money gap.**

```sql
SELECT id, filename, lines, matched,
       short_paid + excess_paid + not_remitted + unknown AS problems,
       ROUND(expected_total, 2) AS expected_inr,
       ROUND(remitted_total, 2) AS remitted_inr,
       ROUND(remitted_total - expected_total, 2) AS gap_inr
FROM recon_runs
ORDER BY uploaded_at;
```

| id | filename | lines | matched | problems | expected_inr | remitted_inr | gap_inr |
|---|---|---|---|---|---|---|---|
| RECON-0001 | cod_remittance_2026-11-29.csv | 16 | 13 | 5 | 59,612.5 | 30,059.95 | -29,552.55 |
| RECON-0002 | cod_remittance_2026-12-02.csv | 21 | 18 | 6 | 89,456.9 | 88,163.7 | -1,293.2 |
| RECON-0003 | cod_remittance_2026-12-05.csv | 34 | 29 | 9 | 112,450.15 | 90,741.9 | -21,708.25 |

## q08_seller_file_quality

**Which rules does the seller break most? (one ticket per bad row in the seller files)**

```sql
SELECT rule_code, COUNT(*) AS bad_rows,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS pct_of_bad_rows,
       SUM(status <> 'Resolved') AS still_open
FROM tickets
WHERE type = 'VALIDATION'
GROUP BY rule_code
ORDER BY bad_rows DESC, rule_code;
```

| rule_code | bad_rows | pct_of_bad_rows | still_open |
|---|---|---|---|
| R01 | 2 | 9.5 | 1 |
| R02 | 2 | 9.5 | 1 |
| R03 | 2 | 9.5 | 2 |
| R06 | 2 | 9.5 | 1 |
| R08 | 2 | 9.5 | 1 |
| R09 | 2 | 9.5 | 2 |
| R10 | 2 | 9.5 | 1 |
| R11 | 2 | 9.5 | 1 |
| R12 | 2 | 9.5 | 2 |
| R04 | 1 | 4.8 | 1 |
| R05 | 1 | 4.8 | 1 |
| R07 | 1 | 4.8 | 1 |

## q09_invoice_checks

**Invoice checks on COD orders above ₹3,000: how many passed, failed, or are waiting?**

```sql
SELECT d.status, COUNT(*) AS documents, ROUND(SUM(o.amount)) AS order_value_inr,
       ROUND(SUM(ABS(d.billed_amount - o.amount)), 2) AS total_amount_difference_inr
FROM documents d
JOIN orders o ON o.order_id = d.order_id
GROUP BY d.status
ORDER BY documents DESC;
```

| status | documents | order_value_inr | total_amount_difference_inr |
|---|---|---|---|
| Verified | 40 | 433,934 | 0 |
| Pending | 5 | 40,281 | 900 |
| Mismatch | 1 | 4,436 | 0 |

## q10_maker_checker

**Every high-value ticket that went through approval: who fixed it, who approved it.**

```sql
SELECT id, ROUND(amount) AS amount_inr, status, submitted_by AS maker, approved_by AS checker,
       CASE WHEN submitted_by = 'System' THEN 'auto-closed: order delivered'
            WHEN status = 'Pending approval' THEN 'waiting'
            WHEN submitted_by = approved_by THEN 'VIOLATION' ELSE 'ok' END AS four_eyes
FROM tickets
WHERE needs_approval = 1 AND status IN ('Pending approval', 'Resolved') AND submitted_by IS NOT NULL
ORDER BY status, amount DESC
LIMIT 15;
```

| id | amount_inr | status | maker | checker | four_eyes |
|---|---|---|---|---|---|
| TKT-1085 | 19,849 | Pending approval | Divya N (Team Lead) | – | waiting |
| TKT-1039 | 78,503 | Resolved | Mahima R | Divya N (Team Lead) | ok |
| TKT-1006 | 31,977 | Resolved | Mahima R | Divya N (Team Lead) | ok |
| TKT-1019 | 30,178 | Resolved | Priya K | Divya N (Team Lead) | ok |
| TKT-1012 | 24,529 | Resolved | Priya K | Divya N (Team Lead) | ok |
| TKT-1053 | 21,960 | Resolved | Mahima R | Divya N (Team Lead) | ok |
| TKT-1005 | 19,702 | Resolved | Priya S | Divya N (Team Lead) | ok |
| TKT-1048 | 19,702 | Resolved | Priya S | Divya N (Team Lead) | ok |
| TKT-1049 | 18,401 | Resolved | Mahima R | Divya N (Team Lead) | ok |
| TKT-1073 | 17,919 | Resolved | Mahima R | Divya N (Team Lead) | ok |
| TKT-1033 | 11,059 | Resolved | Priya S | Divya N (Team Lead) | ok |
| TKT-1045 | 10,998 | Resolved | Priya S | Divya N (Team Lead) | ok |

## q11_data_integrity

**Health checks that must all return 0. Any other number is a bug.**

```sql
SELECT 'COD order above ₹50,000' AS check_name,
       (SELECT COUNT(*) FROM orders WHERE payment_mode = 'COD' AND amount > 50000) AS problems
UNION ALL SELECT 'Same AWB on two orders',
       (SELECT COUNT(*) FROM (SELECT awb FROM orders WHERE awb IS NOT NULL GROUP BY awb HAVING COUNT(*) > 1))
UNION ALL SELECT 'Open SLA ticket on a delivered order',
       (SELECT COUNT(*) FROM tickets t JOIN orders o ON o.order_id = t.order_id
         WHERE t.type = 'SLA' AND t.status <> 'Resolved' AND o.status IN ('Delivered', 'Returned', 'Cancelled'))
UNION ALL SELECT 'Approval flag wrong for the amount',
       (SELECT COUNT(*) FROM tickets WHERE needs_approval <> (amount >= 10000))
UNION ALL SELECT 'Ticket approved by the person who resolved it',
       (SELECT COUNT(*) FROM tickets WHERE approved_by IS NOT NULL AND approved_by = submitted_by AND submitted_by <> 'System')
UNION ALL SELECT 'Order delivered before it was placed',
       (SELECT COUNT(*) FROM orders WHERE delivered_at IS NOT NULL AND julianday(delivered_at) < julianday(order_date))
UNION ALL SELECT 'Two open tickets for the same order and rule',
       (SELECT COUNT(*) FROM (SELECT order_id, rule_code FROM tickets WHERE status <> 'Resolved' AND order_id IS NOT NULL
         GROUP BY order_id, rule_code HAVING COUNT(*) > 1))
UNION ALL SELECT 'Courier COD payment below zero (QA-BUG-16)',
       (SELECT COUNT(*) FROM recon_lines WHERE remitted < 0);
```

| check_name | problems |
|---|---|
| COD order above ₹50,000 | 0 |
| Same AWB on two orders | 0 |
| Open SLA ticket on a delivered order | 0 |
| Approval flag wrong for the amount | 0 |
| Ticket approved by the person who resolved it | 0 |
| Order delivered before it was placed | 0 |
| Two open tickets for the same order and rule | 0 |
| Courier COD payment below zero (QA-BUG-16) | 0 |

## q12_history_monthly

**2025 history: orders, late deliveries and returns by month.**

```sql
SELECT order_month,
       COUNT(*) AS orders,
       ROUND(100.0 * SUM(sla_breached) / SUM(order_status IN ('Delivered', 'Returned')), 1) AS late_pct,
       ROUND(100.0 * SUM(is_returned) / COUNT(*), 1) AS return_pct,
       ROUND(SUM(net_revenue) / 100000.0, 2) AS net_revenue_lakh,
       MAX(festive_season) AS festive
FROM history_orders
GROUP BY order_month
ORDER BY order_month;
```

| order_month | orders | late_pct | return_pct | net_revenue_lakh | festive |
|---|---|---|---|---|---|
| 2025-01 | 436 | 15.9 | 11.5 | 15.11 | 0 |
| 2025-02 | 353 | 13.5 | 11 | 12.11 | 0 |
| 2025-03 | 482 | 15.2 | 10.6 | 15.88 | 0 |
| 2025-04 | 389 | 14.4 | 11.1 | 11.37 | 0 |
| 2025-05 | 473 | 15.5 | 12.5 | 17.37 | 0 |
| 2025-06 | 350 | 16.6 | 11.4 | 14.59 | 0 |
| 2025-07 | 475 | 14.2 | 11.8 | 15.83 | 0 |
| 2025-08 | 491 | 16.1 | 9.6 | 17.16 | 0 |
| 2025-09 | 483 | 16.8 | 11.4 | 16.84 | 0 |
| 2025-10 | 706 | 60.1 | 12.6 | 21.35 | 1 |
| 2025-11 | 752 | 62.5 | 12.2 | 24.14 | 1 |
| 2025-12 | 551 | 16.7 | 8.9 | 18.94 | 0 |

## q13_history_courier_region

**2025 history: late-delivery rate for each courier in each region (where is the problem?).**

```sql
SELECT courier, region,
       SUM(order_status IN ('Delivered', 'Returned')) AS delivered,
       ROUND(100.0 * SUM(sla_breached) / SUM(order_status IN ('Delivered', 'Returned')), 1) AS late_pct
FROM history_orders
GROUP BY courier, region
HAVING delivered >= 50
ORDER BY late_pct DESC
LIMIT 10;
```

| courier | region | delivered | late_pct |
|---|---|---|---|
| India Post | East | 59 | 76.3 |
| India Post | North | 111 | 65.8 |
| India Post | South | 302 | 65.2 |
| India Post | West | 185 | 54.1 |
| Delhivery | East | 138 | 47.1 |
| Ecom Express | East | 104 | 47.1 |
| XpressBees | East | 102 | 40.2 |
| Ecom Express | North | 188 | 27.7 |
| Delhivery | South | 771 | 26.2 |
| Ecom Express | South | 471 | 25.7 |

## q14_history_return_reasons

**2025 history: why do customers return orders, and is it worse for COD?**

```sql
SELECT return_reason,
       COUNT(*) AS returns,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS pct,
       SUM(payment_mode = 'COD') AS cod_returns
FROM history_orders
WHERE is_returned = 1 AND return_reason <> ''
GROUP BY return_reason
ORDER BY returns DESC;
```

| return_reason | returns | pct | cod_returns |
|---|---|---|---|
| Damaged in transit | 149 | 22.2 | 59 |
| Size / fit issue | 144 | 21.5 | 41 |
| Changed mind | 109 | 16.3 | 37 |
| Defective product | 85 | 12.7 | 21 |
| Wrong item delivered | 85 | 12.7 | 27 |
| Late delivery | 74 | 11 | 29 |
| Expired / near expiry | 24 | 3.6 | 10 |

## q15_daily_orders_running_total

**Orders per day (IST) for the last 14 days, with a running total and a 7-day average.**

```sql
WITH daily AS (
  SELECT date(order_date, '+5 hours', '+30 minutes') AS day_ist, COUNT(*) AS orders, ROUND(SUM(amount)) AS value_inr
  FROM orders
  WHERE julianday(order_date) >= julianday('now', '-14 days')
  GROUP BY day_ist
)
SELECT day_ist, orders, value_inr,
       SUM(orders) OVER (ORDER BY day_ist) AS running_orders,
       ROUND(AVG(orders) OVER (ORDER BY day_ist ROWS BETWEEN 6 PRECEDING AND CURRENT ROW), 1) AS avg_7d
FROM daily
ORDER BY day_ist;
```

| day_ist | orders | value_inr | running_orders | avg_7d |
|---|---|---|---|---|
| 2026-11-22 | 52 | 278,218 | 52 | 52 |
| 2026-11-23 | 41 | 79,579 | 93 | 46.5 |
| 2026-11-24 | 39 | 122,795 | 132 | 44 |
| 2026-11-25 | 38 | 114,375 | 170 | 42.5 |
| 2026-11-26 | 51 | 301,791 | 221 | 44.2 |
| 2026-11-27 | 44 | 278,476 | 265 | 44.2 |
| 2026-11-28 | 48 | 129,656 | 313 | 44.7 |
| 2026-11-29 | 50 | 184,100 | 363 | 44.4 |
| 2026-11-30 | 48 | 172,469 | 411 | 45.4 |
| 2026-12-01 | 41 | 176,209 | 452 | 45.7 |
| 2026-12-02 | 50 | 198,876 | 502 | 47.4 |
| 2026-12-03 | 46 | 197,167 | 548 | 46.7 |
| 2026-12-04 | 84 | 196,710 | 632 | 52.4 |
| 2026-12-05 | 60 | 139,549 | 692 | 54.1 |
