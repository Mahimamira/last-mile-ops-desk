-- Last Mile Ops Desk: the SQL behind the daily MIS.
-- SQLite. Times are stored in UTC (ISO text); "+5 hours +30 minutes" turns them into IST.
-- Each query starts with "-- name:" and a one-line question. run_queries.py runs them all
-- against a snapshot of the app database and writes the answers to results.md.

-- name: q01_open_work_by_type
-- Q: How much work is open right now, by problem type and priority?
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

-- name: q02_overdue_tickets
-- Q: Which tickets have missed their TAT deadline, and by how long?
SELECT id, type, priority, status, COALESCE(owner, '(unassigned)') AS owner,
       strftime('%d-%m %H:%M', due_at, '+5 hours', '+30 minutes') AS due_ist,
       ROUND((julianday('now') - julianday(due_at)) * 24, 1)       AS hours_overdue
FROM tickets
WHERE status <> 'Resolved' AND julianday(due_at) < julianday('now')
ORDER BY hours_overdue DESC
LIMIT 15;

-- name: q03_agent_scorecard_7d
-- Q: Per agent, last 7 days: tickets closed, average hours to close, and % closed within TAT (automatic closes by the System are left out).
SELECT COALESCE(submitted_by, owner) AS person,
       COUNT(*) AS closed,
       ROUND(AVG((julianday(resolved_at) - julianday(created_at)) * 24), 1) AS avg_hours,
       ROUND(100.0 * SUM(julianday(resolved_at) <= julianday(due_at)) / COUNT(*), 1) AS pct_within_tat
FROM tickets
WHERE status = 'Resolved' AND julianday(resolved_at) >= julianday('now', '-7 days')
  AND COALESCE(submitted_by, owner) <> 'System'
GROUP BY person
ORDER BY closed DESC;

-- name: q04_courier_sla_30d
-- Q: Which courier keeps the delivery promise? (orders delivered in the last 30 days)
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

-- name: q05_late_and_still_moving
-- Q: Orders past their promise date that are still not delivered, by courier and city.
SELECT courier, city, COUNT(*) AS late_orders,
       ROUND(MAX(julianday('now') - julianday(promised_at)), 1) AS worst_days_late,
       ROUND(SUM(amount)) AS value_inr
FROM orders
WHERE status IN ('Placed', 'Packed', 'In transit', 'Out for delivery')
  AND julianday(promised_at) < julianday('now')
GROUP BY courier, city
ORDER BY late_orders DESC, value_inr DESC
LIMIT 15;

-- name: q06_cod_cash_with_couriers
-- Q: COD money collected by couriers but not yet paid to us, with ageing buckets.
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

-- name: q07_reconciliation_runs
-- Q: For every courier file we matched: how many lines, how many problems, and the money gap.
SELECT id, filename, lines, matched,
       short_paid + excess_paid + not_remitted + unknown AS problems,
       ROUND(expected_total, 2) AS expected_inr,
       ROUND(remitted_total, 2) AS remitted_inr,
       ROUND(remitted_total - expected_total, 2) AS gap_inr
FROM recon_runs
ORDER BY uploaded_at;

-- name: q08_seller_file_quality
-- Q: Which rules does the seller break most? (one ticket per bad row in the seller files)
SELECT rule_code, COUNT(*) AS bad_rows,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS pct_of_bad_rows,
       SUM(status <> 'Resolved') AS still_open
FROM tickets
WHERE type = 'VALIDATION'
GROUP BY rule_code
ORDER BY bad_rows DESC, rule_code;

-- name: q09_invoice_checks
-- Q: Invoice checks on COD orders above ₹3,000: how many passed, failed, or are waiting?
SELECT d.status, COUNT(*) AS documents, ROUND(SUM(o.amount)) AS order_value_inr,
       ROUND(SUM(ABS(d.billed_amount - o.amount)), 2) AS total_amount_difference_inr
FROM documents d
JOIN orders o ON o.order_id = d.order_id
GROUP BY d.status
ORDER BY documents DESC;

-- name: q10_maker_checker
-- Q: Every high-value ticket that went through approval: who fixed it, who approved it.
SELECT id, ROUND(amount) AS amount_inr, status, submitted_by AS maker, approved_by AS checker,
       CASE WHEN submitted_by = 'System' THEN 'auto-closed: order delivered'
            WHEN status = 'Pending approval' THEN 'waiting'
            WHEN submitted_by = approved_by THEN 'VIOLATION' ELSE 'ok' END AS four_eyes
FROM tickets
WHERE needs_approval = 1 AND status IN ('Pending approval', 'Resolved') AND submitted_by IS NOT NULL
ORDER BY status, amount DESC
LIMIT 15;

-- name: q11_data_integrity
-- Q: Health checks that must all return 0. Any other number is a bug.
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

-- name: q12_history_monthly
-- Q: 2025 history: orders, late deliveries and returns by month.
SELECT order_month,
       COUNT(*) AS orders,
       ROUND(100.0 * SUM(sla_breached) / SUM(order_status IN ('Delivered', 'Returned')), 1) AS late_pct,
       ROUND(100.0 * SUM(is_returned) / COUNT(*), 1) AS return_pct,
       ROUND(SUM(net_revenue) / 100000.0, 2) AS net_revenue_lakh,
       MAX(festive_season) AS festive
FROM history_orders
GROUP BY order_month
ORDER BY order_month;

-- name: q13_history_courier_region
-- Q: 2025 history: late-delivery rate for each courier in each region (where is the problem?).
SELECT courier, region,
       SUM(order_status IN ('Delivered', 'Returned')) AS delivered,
       ROUND(100.0 * SUM(sla_breached) / SUM(order_status IN ('Delivered', 'Returned')), 1) AS late_pct
FROM history_orders
GROUP BY courier, region
HAVING delivered >= 50
ORDER BY late_pct DESC
LIMIT 10;

-- name: q14_history_return_reasons
-- Q: 2025 history: why do customers return orders, and is it worse for COD?
SELECT return_reason,
       COUNT(*) AS returns,
       ROUND(100.0 * COUNT(*) / SUM(COUNT(*)) OVER (), 1) AS pct,
       SUM(payment_mode = 'COD') AS cod_returns
FROM history_orders
WHERE is_returned = 1 AND return_reason <> ''
GROUP BY return_reason
ORDER BY returns DESC;

-- name: q15_daily_orders_running_total
-- Q: Orders per day (IST) for the last 14 days, with a running total and a 7-day average.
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
