"""Builds qa/test-cases.csv from the list below.

Kept as code (not a hand-edited spreadsheet) so the IDs stay unique and the file can be
re-generated after a test run. Status rules:
  Pass     - run and passed (Vitest, the API/UI suites, or by hand in Chrome)
  Fail     - run and failed (a bug report exists)
  Not run  - written, not run yet
Run:  python3 qa/tools/build_test_cases.py
"""
import csv
from pathlib import Path

HEAD = ["ID", "Module", "Title", "Type", "Priority", "Requirement", "Preconditions", "Steps",
        "Test data", "Expected result", "Automated in", "Status"]

SEEDED = "Database freshly seeded (POST /api/system/reset)"
AGENT = "Role switcher on Agent (Mahima R)"
CHECKER = "Role switcher on Checker (Divya N)"

# (id, module, title, type, priority, requirement, preconditions, steps, data, expected, automated_in, status)
CASES = [
    # ---------------------------------------------------------------- Overview
    ("TC-OV-01", "Overview", "Overview page loads with KPI cards", "Positive", "High", "REQ-01", SEEDED,
     "1. Open /", "-", "HTTP 200. Eight KPI cards (on-time %, orders past promise, open tickets, average time to resolve, COD cash with couriers, held for invoice check, orders today, waiting for approval) and the attention table.",
     "Manual; Selenium", "Pass"),
    ("TC-OV-02", "Overview", "KPI numbers agree with the database", "Positive", "High", "REQ-01", SEEDED,
     "1. Read the Open tickets card\n2. Open /queue, Open tab\n3. Compare counts", "-",
     "Both numbers are the same. Metrics come from the same SQL as the queue.", "Vitest (flow: overview numbers are consistent)", "Pass"),
    ("TC-OV-03", "Overview", "Attention table lists the most urgent tickets and opens them", "Positive", "Medium", "REQ-01", SEEDED,
     "1. Open /\n2. Click a ticket in 'Needs attention'", "-", "Overdue and P1 tickets are at the top. Click goes to /queue?ticket=ID with the ticket open.",
     "Manual (browser, 5 Dec 2026: top 5 were P1 overdue, link /queue?ticket=TKT-1074); Selenium (OverviewTest.attentionTicketLinkOpensTicketSheet)", "Pass"),
    ("TC-OV-04", "Overview", "Long problem text does not break the table", "UI", "Low", "REQ-01", SEEDED,
     "1. Open / at 1440x900\n2. Look at the Problem column", "Ticket with a long title",
     "Text is cut with '...' and the full text shows on hover. No horizontal scroll.", "Manual (browser 1440x900, 5 Dec 2026: text-overflow ellipsis, full text in title, no page scroll)", "Pass"),
    ("TC-OV-05", "Overview", "Role switcher changes who is acting", "Positive", "High", "REQ-04", SEEDED,
     "1. Switch to Checker\n2. Reload\n3. Switch back to Agent", "-",
     "Header shows the chosen person after reload (cookie kept). Approve/Reject buttons only appear for Checker.", "Manual; Selenium", "Pass"),
    ("TC-OV-06", "Overview", "Health check returns row counts", "API", "Medium", "REQ-13", SEEDED,
     "1. GET /api/health", "-", "200 with ok=true and counts of orders and tickets.", "Manual; Postman", "Pass"),

    # ---------------------------------------------------------------- Ticket queue
    ("TC-TK-01", "Ticket queue", "Open tab shows only unfinished tickets", "Positive", "High", "REQ-02", SEEDED,
     "1. Open /queue\n2. Stay on 'Open'", "-", "Only Open, In progress, Escalated and Pending approval tickets are listed.", "Selenium (QueueTest)", "Pass"),
    ("TC-TK-02", "Ticket queue", "Mine tab shows only my tickets", "Positive", "Medium", "REQ-02", AGENT,
     "1. Open /queue\n2. Click 'Mine'", "-", "Every row has owner Mahima R.", "Selenium (QueueTest)", "Pass"),
    ("TC-TK-03", "Ticket queue", "Unassigned tab shows tickets with no owner", "Positive", "Medium", "REQ-02", SEEDED,
     "1. Click 'Unassigned'", "-", "Every row has no owner and is not resolved.", "Selenium (QueueTest)", "Pass"),
    ("TC-TK-04", "Ticket queue", "Overdue tab shows tickets past their TAT", "Positive", "High", "REQ-02", SEEDED,
     "1. Click 'Overdue'", "-", "Every row's due time is in the past and shows 'overdue' in red.", "Selenium (QueueTest)", "Pass"),
    ("TC-TK-05", "Ticket queue", "Approval tab shows tickets waiting for a checker", "Positive", "High", "REQ-04", SEEDED,
     "1. Click 'Approval'", "-", "Only Pending approval tickets are listed.", "Selenium (QueueTest)", "Pass"),
    ("TC-TK-06", "Ticket queue", "Filter by problem type", "Positive", "Medium", "REQ-02", SEEDED,
     "1. Choose 'COD money gap' in the type filter", "Type = RECON", "Only COD money gap tickets are listed; the label in the box reads 'COD money gap'.", "Selenium (QueueTest); Postman (TC-API-013)", "Pass"),
    ("TC-TK-07", "Ticket queue", "Search by ticket or order ID", "Positive", "Medium", "REQ-02", SEEDED,
     "1. Type an order ID in search", "An existing order ID", "Only rows for that order remain.", "Manual (browser, 5 Dec 2026: ORD-500061 left 1 row, TKT-1022)", "Pass"),
    ("TC-TK-08", "Ticket queue", "Ticket sheet shows detail, raw seller row and history", "Positive", "High", "REQ-02", SEEDED,
     "1. Click any ticket row", "-", "Side sheet opens with title, order link, amount, due time and history of every action.", "Manual; Selenium", "Pass"),
    ("TC-TK-09", "Ticket queue", "Deep link opens the ticket", "Positive", "Low", "REQ-02", SEEDED,
     "1. Open /queue?ticket=TKT-1001", "TKT-1001", "Sheet for TKT-1001 is open on load.", "Manual (browser, 5 Dec 2026)", "Pass"),
    ("TC-TK-10", "Ticket life cycle", "Start sets the owner and moves to In progress", "State transition", "High", "REQ-03", AGENT + "; ticket Open, no owner",
     "1. Open ticket\n2. Click Start", "-", "Status In progress, owner Mahima R, entry in history.", "Vitest; Postman; Manual", "Pass"),
    ("TC-TK-11", "Ticket life cycle", "Cannot resolve a ticket that is not started", "Negative", "High", "REQ-03", "Ticket Open",
     "1. PATCH /api/tickets/ID action=resolve", "valid code and note", "409 'Only an In progress ticket can be resolved'. Nothing changes.", "Vitest; Postman", "Pass"),
    ("TC-TK-12", "Ticket life cycle", "Only the owner can resolve", "Negative", "High", "REQ-03", "Ticket In progress, owner Mahima R",
     "1. Resolve as Priya K (x-actor-name header)", "-", "403 'Only the owner (Mahima R) can resolve this ticket'.", "Vitest; Postman", "Pass"),
    ("TC-TK-13", "Ticket life cycle", "Resolution code must belong to the ticket type", "Negative", "High", "REQ-03", "Ticket In progress",
     "1. Resolve with code 'Because'", "resolution_code=Because", "400 listing the allowed codes.", "Vitest; Postman", "Pass"),
    ("TC-TK-14", "Ticket life cycle", "Note must be at least 10 characters (boundary)", "Boundary", "High", "REQ-03", "Ticket In progress",
     "1. Resolve with a 9-character note\n2. Resolve with a 10-character note", "'123456789' / '1234567890'",
     "9 chars: 400 'note must be at least 10 characters'. 10 chars: accepted.", "Vitest ('ok' case); Postman (boundary)", "Pass"),
    ("TC-TK-15", "Ticket life cycle", "A resolved ticket cannot be started again", "Negative", "Medium", "REQ-03", "Ticket Resolved",
     "1. Click Start / PATCH action=start", "-", "409. Status stays Resolved.", "Vitest; Postman", "Pass"),
    ("TC-TK-16", "Ticket life cycle", "Escalate needs a note and sets Escalated", "State transition", "Medium", "REQ-03", "Ticket Open or In progress",
     "1. Escalate with an empty note\n2. Escalate with a proper note", "'' / 'Courier hub not answering for 2 hours'",
     "Empty: 400. Proper note: status Escalated and priority P1. Start works again from Escalated.", "Postman (TC-API-018, 019); Manual (curl, empty note)", "Pass"),
    ("TC-TK-19", "Ticket life cycle", "Assign only to a real agent", "Negative", "Medium", "REQ-03", SEEDED,
     "1. PATCH action=assign owner='Nobody Here'\n2. PATCH action=assign owner='Priya K'", "-", "1: 400 listing the agents. 2: 200, owner Priya K.", "Postman (TC-API-070); Vitest", "Pass"),
    ("TC-TK-17", "Ticket life cycle", "Unknown ticket ID returns 404", "Negative", "Low", "REQ-13", SEEDED,
     "1. GET /api/tickets/TKT-0000", "TKT-0000", "404 'Ticket TKT-0000 not found'.", "Postman (TC-API-033)", "Pass"),
    ("TC-TK-18", "Ticket life cycle", "TAT due time follows priority", "Positive", "High", "REQ-02", SEEDED,
     "1. Open a P1, a P2 and a P3 ticket\n2. Compare created and due times", "-", "Due = created + 4h (P1), 24h (P2), 48h (P3). An escalated ticket (now P1) is due within 4 h of escalation.", "Manual (curl over all tickets); Vitest (QA-BUG-10); Postman (TC-API-071)", "Pass"),

    # ---------------------------------------------------------------- Maker-checker
    ("TC-MC-01", "Maker-checker", "Ticket on an order of ₹10,000 or more goes to Pending approval", "Boundary", "High", "REQ-04", AGENT + "; ticket worth ₹10,000+ In progress",
     "1. Resolve with a valid code and note", "TKT-1082 (₹45,579) in the manual run", "Status Pending approval, not Resolved. Agent sees 'waiting for a checker'.", "Vitest; Postman; Manual", "Pass"),
    ("TC-MC-02", "Maker-checker", "Ticket under ₹10,000 resolves straight away", "Boundary", "High", "REQ-04", AGENT + "; ticket under ₹10,000 In progress",
     "1. Resolve with a valid code and note", "Amount ₹9,999 or less", "Status Resolved, resolved_at set, no approval needed.", "Postman (TC-API-016)", "Pass"),
    ("TC-MC-03", "Maker-checker", "An agent cannot approve", "Negative", "High", "REQ-04", AGENT + "; ticket Pending approval",
     "1. PATCH action=approve as agent", "-", "403 'Only a checker can approve or reject'.", "Vitest; Postman", "Pass"),
    ("TC-MC-04", "Maker-checker", "The maker cannot approve their own work", "Negative", "High", "REQ-04", "Ticket submitted by Mahima R",
     "1. Approve as checker with name Mahima R", "-", "403 'You cannot approve your own resolution'.", "Vitest", "Pass"),
    ("TC-MC-05", "Maker-checker", "Checker approves", "Positive", "High", "REQ-04", CHECKER + "; ticket Pending approval",
     "1. Open /queue, Approval tab\n2. Open ticket\n3. Approve", "TKT-1082 in the manual run", "Status Resolved, approved_by 'Divya N (Team Lead)'.", "Vitest; Postman; Manual; Selenium", "Pass"),
    ("TC-MC-06", "Maker-checker", "Checker rejects with a reason", "Positive", "High", "REQ-04", CHECKER + "; ticket Pending approval",
     "1. Reject with a note of 10+ characters", "'UTR does not match the bank statement'", "Status back to In progress, note starts 'Rejected by Divya N'. Short note: 400.", "Postman (TC-API-025, 026)", "Pass"),
    ("TC-MC-08", "Maker-checker", "Checker sees no Approve button on her own resolution", "UI", "Medium", "REQ-04", CHECKER,
     "1. Start and resolve a ₹10,000+ ticket as the checker\n2. Look at the ticket sheet", "-",
     "No Approve / Send back buttons; a note says another checker must approve. (Regression for QA-BUG-14.)", "Selenium (TicketLifecycleTest)", "Pass"),
    ("TC-MC-07", "Maker-checker", "Every step is written to the audit log", "Positive", "High", "REQ-12", "After TC-MC-05",
     "1. Open /reports\n2. Search the ticket ID in the audit table", "-",
     "created -> started -> submitted_for_approval -> approved, each with time and person.", "Vitest; Manual", "Pass"),

    # ---------------------------------------------------------------- SLA watch
    ("TC-SLA-01", "SLA watch", "Promise date is 5 days for metro, 7 for tier-2", "Positive", "High", "REQ-05", SEEDED,
     "1. Open an order in Chennai\n2. Open an order in a tier-2 city\n3. Compare Placed and Promised by", "-",
     "Tier-1: +5 days. Tier-2: +7 days. Sheet says which rule applied.", "Manual (browser, 5 Dec 2026: ORD-500586 Bhubaneswar shows 'tier-2 city, 7 days'; API check over 200 orders found only +5 for tier 1 and +7 for tier 2)", "Pass"),
    ("TC-SLA-02", "SLA watch", "Order due within 24 h gets an at-risk ticket (P2)", "Positive", "High", "REQ-05", "Undelivered order due in < 24 h",
     "1. Load any page (the watch runs on every load)", "-", "One SLA_RISK ticket, priority P2.", "Vitest (seed checks)", "Pass"),
    ("TC-SLA-03", "SLA watch", "Order past its promise date gets a breach ticket (P1)", "Positive", "High", "REQ-05", "Undelivered order past promise",
     "1. Run the watch with a clock after the promise date", "-", "One SLA_BREACH ticket, priority P1, due in 4 h.", "Vitest", "Pass"),
    ("TC-SLA-04", "SLA watch", "At-risk ticket is upgraded, not duplicated", "Positive", "High", "REQ-05", "Order with an open SLA_RISK ticket",
     "1. Move the clock past the promise date\n2. Run the watch", "-", "Same ticket now SLA_BREACH / P1. Still one SLA ticket on the order.", "Vitest", "Pass"),
    ("TC-SLA-05", "SLA watch", "Running the watch twice creates nothing new", "Positive", "High", "REQ-05", SEEDED,
     "1. Run the watch\n2. Run it again", "-", "Second run: created 0, upgraded 0, closed 0.", "Vitest", "Pass"),
    ("TC-SLA-06", "SLA watch", "Delivered order's SLA ticket closes itself", "Positive", "Medium", "REQ-05", "Order delivered with an open SLA ticket",
     "1. Run the watch", "-", "Ticket Resolved with code 'Delivered', by System, logged as ticket.auto_closed.", "Vitest (seed: no open SLA ticket on a delivered order)", "Pass"),
    ("TC-SLA-07", "SLA watch", "SLA job can be triggered through the API", "API", "Medium", "REQ-05", SEEDED,
     "1. POST /api/system/sla-watch", "-", "200 with created / upgraded / autoClosed counts; second run all 0.", "Postman (TC-API-005, 006)", "Pass"),

    # ---------------------------------------------------------------- Seller file upload (batch validation)
    ("TC-BAT-01", "Seller file", "Check file (dry run) writes nothing", "Positive", "High", "REQ-06", SEEDED,
     "1. Open /upload\n2. Use today's sample\n3. Click 'Check file'", "sample orders file, 52 rows",
     "Report shows 52 rows, 40 valid, 12 held. No orders or tickets are saved.", "Vitest; Manual; Selenium", "Pass"),
    ("TC-BAT-02", "Seller file", "Save accepts good rows and raises one ticket per bad row", "Positive", "High", "REQ-06", "After TC-BAT-01",
     "1. Click 'Save'", "same file", "40 orders added with source BATCH-000x, 12 'Bad row in seller file' tickets.", "Vitest; Manual; Selenium", "Pass"),
    ("TC-BAT-03", "Seller file", "Uploading the same file again is caught", "Negative", "High", "REQ-06", "After TC-BAT-02",
     "1. Upload the same file and save", "same file", "0 valid. Every row fails R02 (duplicate of an order already in the system).", "Vitest", "Pass"),
    ("TC-BAT-04", "Seller file", "File with missing columns is refused", "Negative", "High", "REQ-06", SEEDED,
     "1. Upload a CSV with only order_id, city", "order_id,city\\nX,Y", "400 'Missing column ...'. Nothing saved.", "Vitest; Postman", "Pass"),
    ("TC-BAT-05", "Seller file", "Empty file is refused", "Negative", "Medium", "REQ-06", SEEDED,
     "1. POST an empty body to /api/batches", "empty body", "400 saying the file is empty; nothing saved.", "Postman (TC-API-050)", "Pass"),
    ("TC-BAT-06", "Seller file", "File over 2 MB is refused", "Negative", "Low", "REQ-13", SEEDED,
     "1. POST a 2.1 MB body", "-", "413 'File is larger than 2 MB'.", "Manual (curl, 2.1 MB body)", "Pass"),
    ("TC-BAT-07", "Seller file", "R01 required field missing", "Negative", "High", "REQ-06", "-", "1. Validate a row with an empty customer name", "customer_name=''", "Row held with R01.", "Vitest", "Pass"),
    ("TC-BAT-08", "Seller file", "R02 duplicate inside the file and against the system", "Negative", "High", "REQ-06", "-",
     "1. Same row twice\n2. Order ID that already exists", "ORD-7120501", "Second copy and existing ID both held with R02; first copy accepted.", "Vitest", "Pass"),
    ("TC-BAT-09", "Seller file", "R03 impossible date", "Negative", "High", "REQ-06", "-", "1. Validate date 31/02/2026", "31/02/2026", "Row held with R03.", "Vitest", "Pass"),
    ("TC-BAT-10", "Seller file", "R04 future date, using the India (IST) day", "Boundary", "High", "REQ-06", "Clock at 03:30 IST",
     "1. Validate today's date\n2. Validate tomorrow's date", "2026-12-05 / 2026-12-06 at 2026-12-05 03:30 IST",
     "Today accepted; tomorrow held with R04. (Regression for QA-BUG-07.)", "Vitest", "Pass"),
    ("TC-BAT-11", "Seller file", "R05 order older than 30 days", "Boundary", "Medium", "REQ-06", "-", "1. Validate a date 64 days old", "2026-10-01", "Row held with R05.", "Vitest", "Pass"),
    ("TC-BAT-12", "Seller file", "R06 quantity 0, decimal or above 20", "Boundary", "High", "REQ-06", "-",
     "1. Validate quantity 0, 1.5, 21 and 1, 20", "0 / 1.5 / 21 / 1 / 20", "0, 1.5, 21 held with R06; 1 and 20 accepted.", "Vitest", "Pass"),
    ("TC-BAT-13", "Seller file", "R07 price is not a number", "Negative", "Medium", "REQ-06", "-", "1. Validate price 'TBD'", "TBD", "Row held with R07.", "Vitest", "Pass"),
    ("TC-BAT-14", "Seller file", "R08 city not served", "Negative", "Medium", "REQ-06", "-", "1. Validate city Shimla", "Shimla", "Row held with R08.", "Vitest", "Pass"),
    ("TC-BAT-15", "Seller file", "R09 pincode wrong length or from another city", "Negative", "High", "REQ-06", "-",
     "1. Validate 5-digit pincode\n2. Bengaluru pincode on a Chennai order", "60004 / 560034", "Both held with R09.", "Vitest", "Pass"),
    ("TC-BAT-16", "Seller file", "R10 unknown courier", "Negative", "Medium", "REQ-06", "-", "1. Validate courier Shadowfax", "Shadowfax", "Row held with R10.", "Vitest", "Pass"),
    ("TC-BAT-17", "Seller file", "R11 unknown payment mode", "Negative", "Medium", "REQ-06", "-", "1. Validate payment EMI", "EMI", "Row held with R11.", "Vitest", "Pass"),
    ("TC-BAT-18", "Seller file", "R12 COD above ₹50,000; same order prepaid is fine", "Boundary", "High", "REQ-06", "-",
     "1. COD order of ₹61,996\n2. Same order paid by UPI", "4 x 15,499", "COD held with R12; UPI accepted.", "Vitest", "Pass"),
    ("TC-BAT-19", "Seller file", "Every error on a row is reported, not just the first", "Negative", "Medium", "REQ-06", "-",
     "1. Validate a row with six problems", "Shimla, 12, qty 0, TBD, EMI, Shadowfax", "Row lists R06, R07, R08, R09, R10, R11.", "Vitest", "Pass"),
    ("TC-BAT-20", "Seller file", "City spelling is fixed, not rejected", "Positive", "Medium", "REQ-07", "-",
     "1. Validate city 'Madras'", "Madras", "Row accepted; fix logged Madras -> Chennai.", "Vitest", "Pass"),
    ("TC-BAT-21", "Seller file", "Three date formats are read", "Positive", "Medium", "REQ-07", "-",
     "1. Validate 04/12/2026, 04-Dec-2026, 2026-12-04", "-", "All become 2026-12-04.", "Vitest", "Pass"),
    ("TC-BAT-22", "Seller file", "Price text and payment labels are cleaned", "Positive", "Medium", "REQ-07", "-",
     "1. Validate '₹1,299.00' and 'Cash on Delivery'", "-", "Price 1299, payment COD, no error.", "Vitest", "Pass"),

    # ---------------------------------------------------------------- Invoice check (OCR)
    ("TC-DOC-01", "Invoice check", "Every COD order above ₹3,000 needs an invoice check", "Positive", "High", "REQ-08", SEEDED,
     "1. Open /documents", "-", "Each listed document belongs to a COD order above ₹3,000.", "Manual; Postman (TC-API-052)", "Pass"),
    ("TC-DOC-02", "Invoice check", "Matching invoice is verified", "Positive", "High", "REQ-08", "Pending document whose invoice matches",
     "1. Open the document\n2. Click Run OCR", "-", "All checks green (order reference, customer name, amount), status Verified, confidence and time shown.", "Vitest; Selenium", "Pass"),
    ("TC-DOC-03", "Invoice check", "Wrong amount on invoice is caught and raises a ticket", "Negative", "High", "REQ-08", "DOC-0002 pending",
     "1. Open DOC-0002\n2. Run OCR", "Invoice ₹11,168.15 vs order ₹12,068.15",
     "Amount check red, status Mismatch, 'Invoice mismatch' ticket raised (TKT-1112 in the manual run).", "Vitest; Manual", "Pass"),
    ("TC-DOC-04", "Invoice check", "OCR result shows confidence and time taken", "UI", "Medium", "REQ-08", "After TC-DOC-02",
     "1. Look under the checks", "-", "Confidence % and seconds shown; raw OCR text visible.", "Manual (browser, 5 Dec 2026: DOC-0043 showed 94%, 0.49 s, engine and raw text)", "Pass"),
    ("TC-DOC-05", "Invoice check", "Reading tolerates OCR noise", "Positive", "Medium", "REQ-08", "-",
     "1. Parse text with 'Rs.' and broken spaces", "OCR text sample", "Amount and invoice number still read correctly.", "Vitest", "Pass"),
    ("TC-DOC-06", "Invoice check", "Uploading a scan that is not an image is refused", "Negative", "Medium", "REQ-08", "Pending document",
     "1. POST /api/documents/ID/verify with a .txt as field image", "notes.txt", "415 'image must be a PNG or JPG'; document stays Pending. Checking an already-checked document: 409.", "Postman (TC-API-058, 059)", "Pass"),
    ("TC-DOC-07", "Invoice check", "Invoice image is served", "API", "Low", "REQ-08", SEEDED,
     "1. GET /api/documents/DOC-0001/image", "-", "200, content-type image/png.", "Postman (TC-API-053)", "Pass"),

    # ---------------------------------------------------------------- COD reconciliation
    ("TC-REC-01", "COD reconciliation", "Courier file is matched and summarised", "Positive", "High", "REQ-09", SEEDED,
     "1. Open /reconciliation\n2. Use today's sample\n3. Run", "today's sample remittance file (it changes with the date)",
     "Every line has a result; the counts add up to the number of lines; each problem line has a ticket. Example run on 5 Dec 2026 (proof/16): 34 lines, 29 matched, 3 short paid, 1 excess, 4 not remitted, 1 unknown AWB, gap ₹3,159.", "Vitest; Manual; Selenium", "Pass"),
    ("TC-REC-02", "COD reconciliation", "Difference of ₹1 or less counts as matched", "Boundary", "Medium", "REQ-09", "-",
     "1. Remit expected - 1 and expected - 1.01", "-", "First Matched, second Short paid.", "Vitest (COD matching tolerance)", "Pass"),
    ("TC-REC-03", "COD reconciliation", "Delivered COD order missing from the file is 'Not remitted'", "Negative", "High", "REQ-09", SEEDED,
     "1. Run the sample file", "-", "Orders delivered in the period but absent from the file show Not remitted with remitted ₹0.", "Vitest", "Pass"),
    ("TC-REC-04", "COD reconciliation", "Unknown AWB is flagged", "Negative", "High", "REQ-09", SEEDED,
     "1. Run the sample file", "AWB not in the system", "Line Unknown AWB, ticket raised for the amount paid.", "Vitest", "Pass"),
    ("TC-REC-05", "COD reconciliation", "Same file twice: second time is Duplicate, not paid twice", "Negative", "High", "REQ-09", "After TC-REC-01",
     "1. Run the same file again", "same file", "Every line already paid in the first file shows Duplicate; 0 matched, so nothing is counted as paid twice.", "Vitest", "Pass"),
    ("TC-REC-06", "COD reconciliation", "One ticket per problem line", "Positive", "High", "REQ-09", "After TC-REC-01",
     "1. Open /queue, filter COD money gap", "-", "One ticket per short, excess, not-remitted and unknown line, except where the order already has an open ticket for the same gap. No order has two open RECON_MISSING tickets. (Regression for QA-BUG-01.)", "Vitest; Manual", "Pass"),
    ("TC-REC-08", "COD reconciliation", "Sample courier file carries the IST date on every line", "Boundary", "Medium", "REQ-09", "Clock between 00:00 and 05:30 IST",
     "1. GET /api/samples/remittance.csv", "-", "remittance_date and UTR date on every line equal the IST date in the file name.", "Postman (TC-API-060, run at 04:15 IST); Vitest (API-BUG-01)", "Pass"),
    ("TC-REC-07", "COD reconciliation", "Lines filter and deep link", "UI", "Low", "REQ-09", "After TC-REC-01",
     "1. Filter lines by 'Short paid'\n2. Open /reconciliation?run=RECON-0003", "-", "Only short-paid lines shown; link opens that run.", "Manual (browser, 5 Dec 2026, RECON-0001; this check found QA-BUG-16)", "Pass"),
    ("TC-REC-09", "COD reconciliation", "Courier file with a negative or missing amount is refused", "Negative", "High", "REQ-09", "-",
     "1. POST a remittance file with cod_amount -311.00\n2. Repeat with an empty amount and with 'abc'", "-311.00, '', abc",
     "400 'Line 1: cod_amount ... is not an amount of 0 or more'. No run is saved. Seeded and sample files never contain an amount of 0 or less. (Regression for QA-BUG-16.)",
     "Vitest (COD amounts are never negative); Postman (TC-API-073)", "Pass"),

    # ---------------------------------------------------------------- Orders
    ("TC-ORD-01", "Orders", "Filters by status, courier and payment", "Positive", "Medium", "REQ-10", SEEDED,
     "1. Open /orders\n2. Choose Delivered, BlueDart, COD", "-", "Every row matches all three filters; filter boxes show the chosen labels.", "Selenium (OrdersTest: courier filter); Postman (TC-API-008)", "Pass"),
    ("TC-ORD-02", "Orders", "'Late only' shows late and was-late orders", "Positive", "Medium", "REQ-10", SEEDED,
     "1. Click 'Late only'", "-", "Every row's Promised by is red with 'late' or 'was late'.", "Manual; Selenium (OrdersTest.lateOnlyFilterShowsOnlyLateOrders)", "Pass"),
    ("TC-ORD-03", "Orders", "Search by AWB", "Positive", "Medium", "REQ-10", SEEDED,
     "1. Type an AWB", "existing AWB", "Only that order is listed. Searching a city also works. (Regression for QA-BUG-15.)", "Manual (browser, 5 Dec 2026: failed before the fix); Selenium (OrdersTest.searchByAwbFindsTheOrder)", "Pass"),
    ("TC-ORD-04", "Orders", "Order sheet joins tickets, invoice and COD money", "Positive", "High", "REQ-10", SEEDED,
     "1. Click an order with tickets", "-", "Sheet shows order facts, its tickets with links, invoice check and reconciliation lines.", "Manual; Selenium", "Pass"),
    ("TC-ORD-05", "Orders", "Order API: list, filter, 404", "API", "Medium", "REQ-10", SEEDED,
     "1. GET /api/orders\n2. GET /api/orders?status=Delivered&courier=BlueDart\n3. GET /api/orders/ORD-0", "-", "1: 20 rows, newest first. 2: every row matches both filters. 3: 404 naming the order.", "Postman (TC-API-007, 008, 011)", "Pass"),
    ("TC-ORD-06", "Orders", "Bad query values are refused", "Negative", "Low", "REQ-13", SEEDED,
     "1. GET /api/orders?status=Lost", "status=Lost", "400 with the bad field in the issues list.", "Postman (TC-API-012)", "Pass"),

    # ---------------------------------------------------------------- Insights and reports
    ("TC-INS-01", "Insights", "2025 insights read the full year of history", "Positive", "Medium", "REQ-11", SEEDED,
     "1. Open /insights", "-", "Monthly rates chart, courier / region / reason charts and the findings card show 2025 data.", "Vitest; Manual", "Pass"),
    ("TC-INS-02", "Insights", "Courier table numbers match the charts", "Positive", "Low", "REQ-11", SEEDED,
     "1. Compare the courier chart with the courier table", "-", "Same rates in both.", "Manual (screenshot proof/17, 5 Dec 2026: India Post 63.2%, BlueDart 12.1% in chart and table)", "Pass"),
    ("TC-REP-01", "Reports", "Open tickets CSV downloads", "Positive", "Medium", "REQ-12", SEEDED,
     "1. Open /reports\n2. Download open-tickets.csv", "-", "CSV with a header row and one row per open ticket.", "Manual; Postman", "Pass"),
    ("TC-REP-02", "Reports", "All three CSV reports return text/csv", "API", "Medium", "REQ-12", SEEDED,
     "1. GET /api/reports/{name} for each report", "-", "200, content-type text/csv, attachment filename set. Unknown name: 404.", "Postman (TC-API-065, 067, 069)", "Pass"),
    ("TC-REP-03", "Reports", "Audit table search", "Positive", "Medium", "REQ-12", SEEDED,
     "1. Search 'Divya'", "Divya", "Only the checker's actions remain.", "Manual (browser, 5 Dec 2026: 4 rows, all Divya N (Team Lead)); Selenium searches by action (ReportsTest)", "Pass"),
    ("TC-REP-04", "Reports", "API list matches the real routes", "Positive", "Low", "REQ-12", SEEDED,
     "1. Compare the API table with the route folders", "-", "Every listed route exists and answers.", "Manual (curl, 5 Dec 2026: every GET 200, POST sla-watch 200, bad bodies 400); Postman", "Pass"),

    # ---------------------------------------------------------------- Non-functional
    ("TC-NF-01", "Non-functional", "Every page answers under 1 second", "Performance", "Medium", "REQ-13", SEEDED,
     "1. Time GET for all 8 pages", "-", "All 200; 0.11-0.71 s in the manual run.", "Manual (curl)", "Pass"),
    ("TC-NF-02", "Non-functional", "Production build has no errors", "Build", "High", "REQ-13", "-",
     "1. npm run build", "-", "Exit 0, no errors in the log. (Regression for QA-BUG-08.)", "Manual (next build, 5 Dec 2026, run after every fix)", "Pass"),
    ("TC-NF-03", "Non-functional", "Bad JSON body returns 400, not 500", "Negative", "Medium", "REQ-13", SEEDED,
     "1. PATCH /api/tickets/ID with body 'not json'", "-", "400, not 500. (The message names the missing 'action' field.)", "Manual (curl)", "Pass"),
    ("TC-NF-04", "Non-functional", "All times shown in IST", "UI", "Medium", "REQ-13", "-",
     "1. Compare a ticket's created_at (UTC) with the screen", "-", "Screen shows UTC + 5:30.", "Manual (browser, 5 Dec 2026: TKT-1001 created 07:29 UTC, screen 12:59 IST)", "Pass"),
    ("TC-NF-05", "Non-functional", "Negative money is formatted correctly", "UI", "Low", "REQ-13", "-",
     "1. View a short-paid line", "-", "Shown as '−₹487' (minus before the rupee sign). (Regression for QA-BUG-09.)", "Manual (screenshot proof/16: −₹487.20)", "Pass"),
    ("TC-NF-06", "Non-functional", "No errors in the browser console", "UI", "Medium", "REQ-13", SEEDED,
     "1. Visit every page with DevTools open", "-", "No errors or warnings.", "Manual (browser, production build, 5 Dec 2026: 0 console messages on all 8 pages)", "Pass"),
    ("TC-NF-07", "Non-functional", "Reset puts the demo back to a known state", "API", "Medium", "REQ-13", "Any state",
     "1. POST /api/system/reset\n2. GET /api/health", "-", "200; every table loaded again.", "Postman (TC-API-001, 002)", "Pass"),
]


# Requirements, written as user stories. Used for the traceability matrix and the Jira import.
REQS = {
    "REQ-01": ("Overview", "As a team lead, I want one screen with today's numbers and the most urgent tickets, so I know where to start."),
    "REQ-02": ("Work queue", "As an agent, I want one queue with owners, priorities and TAT deadlines, so nothing is forgotten."),
    "REQ-03": ("Ticket life cycle", "As an agent, I want a fixed set of steps (start, resolve with a reason, escalate), so every ticket is handled the same way."),
    "REQ-04": ("Maker-checker", "As a team lead, I want to approve any fix on an order worth ₹10,000 or more, so one person cannot close a costly case alone."),
    "REQ-05": ("SLA watch", "As a team lead, I want a ticket raised when an order is close to or past its delivery promise, so late orders are chased before the customer complains."),
    "REQ-06": ("Seller file checks", "As an agent, I want the seller's daily order file checked against 12 rules, so bad rows never reach the courier."),
    "REQ-07": ("Seller file auto-fixes", "As an agent, I want small format problems fixed automatically, so I only spend time on real problems."),
    "REQ-08": ("Invoice check", "As an agent, I want the invoice of every COD order above ₹3,000 read and compared with the order, so wrong invoices are caught before dispatch."),
    "REQ-09": ("COD reconciliation", "As a finance user, I want the courier's COD payment file matched with delivered orders, so every rupee short, extra or missing is found."),
    "REQ-10": ("Orders", "As an agent, I want to search any order and see its tickets, invoice and COD payment together."),
    "REQ-11": ("Insights", "As a team lead, I want the 2025 history summarised by month, courier, region and reason, so I can see patterns."),
    "REQ-12": ("Reports and audit", "As a team lead, I want CSV reports and a full audit trail of who did what and when."),
    "REQ-13": ("Quality", "As a user, I want the app fast, in IST, with clear errors and a clean build."),
}

# (id, title, severity, jira priority, area, one-line root cause and fix)
BUGS = [
    ("QA-BUG-01", "Running the courier file twice opens a second 'not remitted' ticket for the same order", "Major", "High", "Reconciliation",
     "Tickets were created without checking for an open one on the same order and rule. Fix: skip if one exists."),
    ("QA-BUG-02", "Invoices already marked as checked carry wrong amounts in the demo data", "Minor", "Medium", "Seed data",
     "Seed gave every invoice a random mistake type. Fix: decided invoices are always exact."),
    ("QA-BUG-03", "Overview shows '0 orders placed today' when opened at night", "Minor", "Medium", "Seed data",
     "Seed created orders only between 08:00 and 23:00 IST. Fix: about 12% of orders now fall at night."),
    ("QA-BUG-04", "Work queue crashes: 'Only plain objects can be passed to Client Components'", "Critical", "Highest", "Work queue",
     "node:sqlite rows have a null prototype. Fix: plain() copy before passing rows to the client."),
    ("QA-BUG-05", "A COD order of ₹78,503 exists although COD is capped at ₹50,000", "Major", "High", "Seed data",
     "Payment mode chosen before the amount. Fix: amount first, COD above the limit becomes UPI."),
    ("QA-BUG-06", "The 'on-time, previous 7 days' comparison is misleading", "Minor", "Medium", "Overview",
     "Undelivered (mostly late) orders were left out of the earlier week. Fix: metric removed."),
    ("QA-BUG-07", "Between 00:00 and 05:30 IST every seller-file row is held as 'date in the future'", "Critical", "Highest", "Seller file",
     "'Today' was the UTC day. Fix: use the IST calendar day."),
    ("QA-BUG-08", "Production build logs server errors on 4 API routes", "Minor", "Medium", "API",
     "Error wrapper caught Next.js internal signals. Fix: unstable_rethrow() first."),
    ("QA-BUG-09", "Negative money shown as '₹-487.20'", "Trivial", "Low", "UI",
     "Rupee sign placed before the minus. Fix: sign first, then ₹, then the amount."),
    ("QA-BUG-10", "Escalated ticket becomes P1 but keeps its 24-hour deadline", "Major", "High", "Tickets",
     "Escalate changed the priority but not due_at. Fix: due = earlier of old due and now + 4 h."),
    ("QA-BUG-11", "P3 priority is documented but never used", "Minor", "Medium", "Rules",
     "No rule produced P3. Fix: COD excess paid below ₹10,000 is P3."),
    ("QA-BUG-12", "Sample courier file has the UTC date inside but the IST date in its name (00:00-05:30 IST)", "Minor", "Medium", "API",
     "sampleRemittanceCsv used the UTC day. Fix: use the IST day. Found by the Postman suite (API-BUG-01)."),
    ("QA-BUG-13", "A ticket can be assigned to a name that is not on the team", "Major", "High", "Tickets",
     "assign accepted any text; then no agent could resolve. Fix: owner must be an agent or the checker. Found by the Postman suite."),
    ("QA-BUG-14", "Checker sees an Approve button on her own resolution", "Minor", "Low", "UI",
     "Button shown for every checker; server refused on click. Fix: hide it and explain. Found by the Selenium suite."),
    ("QA-BUG-15", "Orders search finds nothing for an AWB or a city", "Minor", "Medium", "UI",
     "The table searched only its columns; AWB and city are not columns. Fix: the table also searches extra fields. Found by manual TC-ORD-03."),
    ("QA-BUG-16", "Courier 'paid' a negative amount on a short-paid COD line", "Major", "High", "Reconciliation",
     "Generator took up to ₹1,200 off any order; matcher accepted negative or blank amounts. Fix: cap the cut at 40%; refuse bad amounts with 400. Found by manual TC-REC-07."),
    ("QA-BUG-17", "Side sheets stuck at 384 px; invoice comparison table cut off", "Minor", "Medium", "UI",
     "The sheet's own side-specific max width (data-[side=right]:sm:max-w-sm) beat the wider width passed in. Fix: pass the width with the same variant. Found by the Selenium widget screenshots."),
]


# Which automated test or test case now stops each bug from coming back.
BUG_GUARDS = {
    "QA-BUG-01": "TC-REC-06; Vitest flow.test.ts › finds every kind of gap",
    "QA-BUG-02": "TC-DOC-02; Vitest flow.test.ts › verifies a matching one",
    "QA-BUG-03": "TC-OV-01 (checked by hand at night)",
    "QA-BUG-04": "TC-NF-01; every page in the Selenium suite",
    "QA-BUG-05": "Vitest flow.test.ts › never creates a COD order above the COD limit (QA-BUG-05); TC-BAT-18",
    "QA-BUG-06": "Vitest flow.test.ts › overview numbers are consistent",
    "QA-BUG-07": "TC-BAT-10; Vitest validation.test.ts › R04 uses the IST day",
    "QA-BUG-08": "TC-NF-02",
    "QA-BUG-09": "TC-NF-05",
    "QA-BUG-10": "TC-TK-18; Vitest flow.test.ts › escalating a P2 ticket makes it P1; Postman TC-API-071",
    "QA-BUG-11": "Vitest flow.test.ts › excess payments below ₹10,000 are P3; Postman TC-API-072",
    "QA-BUG-12": "TC-REC-08; Postman TC-API-060; Vitest › sample remittance file uses the IST date",
    "QA-BUG-13": "TC-TK-19; Postman TC-API-070; Vitest › assign accepts only real people",
    "QA-BUG-14": "TC-MC-08; Selenium TicketLifecycleTest.checkerCannotApproveOwnResolution",
    "QA-BUG-15": "TC-ORD-03; Selenium OrdersTest.searchByAwbFindsTheOrder",
    "QA-BUG-16": "TC-REC-09; Vitest › COD amounts are never negative; Postman TC-API-073",
    "QA-BUG-17": "Selenium DocumentsTest.runOcrOnPendingInvoice (sheet width and table fit)",
}


def write_traceability(root: Path) -> None:
    lines = [
        "# Traceability matrix",
        "",
        "Each requirement, the test cases that cover it, and where those tests run.",
        "Generated by `qa/tools/build_test_cases.py` from the same data as `test-cases.csv`, so the two always agree.",
        "",
        "| Requirement | Story | Test cases | Run in | Pass | Not run | Fail |",
        "|---|---|---|---|---|---|---|",
    ]
    for rid, (name, story) in REQS.items():
        cs = [c for c in CASES if c[5] == rid]
        tools = sorted({t.split(" (")[0].strip() for c in cs for t in c[10].split(";")})
        count = lambda s: sum(1 for c in cs if c[11] == s)
        lines.append(f"| **{rid}** {name} | {story} | {', '.join(c[0] for c in cs)} | {', '.join(tools)} | {count('Pass')} | {count('Not run')} | {count('Fail')} |")
    uncovered = [r for r in REQS if not any(c[5] == r for c in CASES)]
    lines += ["", f"Requirements with no test case: {', '.join(uncovered) if uncovered else 'none'}.", "",
              "## Bugs and the test cases that now guard them", "", "| Bug | Guarded by |", "|---|---|"]
    for b in BUGS:
        lines.append(f"| {b[0]} {b[1]} | {BUG_GUARDS[b[0]]} |")
    (root / "traceability-matrix.md").write_text("\n".join(lines) + "\n", encoding="utf-8")


def write_jira(root: Path) -> None:
    """CSV in the shape Jira's 'Import issues from CSV' expects. Map the columns on import."""
    with (root / "jira-import.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Issue Type", "Summary", "Description", "Priority", "Labels", "Status", "External ID"])
        for rid, (name, story) in REQS.items():
            cases = ", ".join(c[0] for c in CASES if c[5] == rid)
            w.writerow(["Story", f"{rid} {name}", f"{story}\n\nAcceptance: test cases {cases} pass.", "Medium",
                        "last-mile-ops-desk", "Done", rid])
        for bid, title, sev, prio, area, cause in BUGS:
            w.writerow(["Bug", title, f"Severity: {sev}. Area: {area}.\n{cause}\nFull report: qa/bug-reports.md#{bid.lower()}",
                        prio, f"last-mile-ops-desk severity-{sev.lower()}", "Done", bid])


def main() -> None:
    ids = [c[0] for c in CASES]
    assert len(ids) == len(set(ids)), "duplicate test case IDs"
    assert all(len(c) == len(HEAD) for c in CASES), "a row has the wrong number of columns"
    assert all(c[5] in REQS for c in CASES), "a case points at an unknown requirement"
    root = Path(__file__).resolve().parent.parent
    out = root / "test-cases.csv"
    with out.open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(HEAD)
        w.writerows(CASES)
    write_traceability(root)
    write_jira(root)
    by_status: dict[str, int] = {}
    for c in CASES:
        by_status[c[-1]] = by_status.get(c[-1], 0) + 1
    print(f"wrote {out} with {len(CASES)} cases: {by_status}; traceability-matrix.md; jira-import.csv")


if __name__ == "__main__":
    main()
