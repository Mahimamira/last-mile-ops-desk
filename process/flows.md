# Process flows

These diagrams are written in Mermaid, so GitHub draws them for you. Each one shows how the app behaves, and each rule in them is checked by a test case in `qa/test-cases.csv`.

## 1. The whole desk on one page

```mermaid
flowchart LR
  subgraph IN[Data coming in]
    A[Seller's daily order file<br/>CSV]
    B[Order system<br/>orders, couriers, AWB]
    C[Seller invoices<br/>PNG / JPG scans]
    D[Courier COD payment file<br/>CSV]
  end
  subgraph DESK[Last Mile Ops Desk]
    V{12 rules<br/>R01–R12}
    S{SLA watch<br/>every page load}
    O{OCR + compare<br/>ref, name, amount}
    R{Match by AWB<br/>±₹1}
    Q[(One work queue<br/>owner · priority · due)]
  end
  A --> V -- good rows --> B
  V -- bad row --> Q
  B --> S -- at risk / breached --> Q
  C --> O -- mismatch --> Q
  O -- match --> P[Order released:<br/>Placed → Packed]
  D --> R -- short / excess / missing / unknown --> Q
  Q --> M{₹10,000 or more?}
  M -- no --> X[Resolved]
  M -- yes --> K[Team lead approves] --> X
  Q -.-> L[(Audit log)]
  X --> RP[Overview · Reports · SQL MIS]
```

## 2. Ticket life cycle

```mermaid
stateDiagram-v2
  [*] --> Open: raised by a rule
  Open --> InProgress: start (owner set)
  Open --> Escalated: escalate + note → P1, due ≤ now + 4 h
  InProgress --> Escalated: escalate + note
  Escalated --> InProgress: start
  InProgress --> Resolved: resolve (below ₹10,000)<br/>reason code + note ≥ 10 chars
  InProgress --> PendingApproval: resolve (₹10,000 or more)
  PendingApproval --> Resolved: checker approves<br/>(not the maker)
  PendingApproval --> InProgress: checker rejects + reason
  Open --> Resolved: System, order delivered (SLA only)
  Resolved --> [*]
  state "In progress" as InProgress
  state "Pending approval" as PendingApproval
```

Every move that is not drawn above is refused by the API. For example, resolving an Open ticket returns 409, and approving your own resolution returns 403.

## 3. Seller file: check, then save

```mermaid
flowchart TD
  U[Agent uploads CSV] --> H{All 11 columns present?}
  H -- no --> E1[400: Missing column …<br/>nothing saved]
  H -- yes --> F[For each row: auto-fix<br/>city spelling · date format · ₹ text · payment label]
  F --> RU[Apply R01–R12,<br/>collect every error on the row]
  RU --> DR{Check only<br/>or Save?}
  DR -- check --> REP[Report: accepted / fixed / held by rule<br/>nothing written]
  DR -- save --> W[Good rows → orders, source = BATCH-x<br/>Held rows → one P2 ticket each<br/>Batch + audit entry]
```

## 4. SLA watch for one undelivered order

```mermaid
flowchart TD
  O[Undelivered order] --> T{Time left before<br/>the promise date}
  T -- more than 24 h --> N[Nothing]
  T -- 24 h or less --> R1{SLA ticket<br/>already exists?}
  R1 -- no --> RISK[New SLA at risk ticket, P2]
  R1 -- yes --> N
  T -- promise passed --> B1{Open at-risk ticket?}
  B1 -- yes --> UP[Upgrade it to breached<br/>P1, due in 4 h]
  B1 -- no, and no breach yet --> BR[New SLA breached ticket, P1]
  D[Order delivered / returned / cancelled] --> C[Close its open SLA tickets<br/>by System, reason Delivered]
```

## 5. COD reconciliation: one line of the courier file

```mermaid
flowchart TD
  F[Courier file] --> V{Every amount is<br/>a number ≥ 0?}
  V -- no --> RJ[400: whole file refused,<br/>error names the line]
  V -- yes --> L[Line: AWB, amount paid]
  L --> K{AWB is one of<br/>our orders?}
  K -- no --> UNK[Unknown AWB → ticket]
  K -- yes --> P{Already paid in<br/>an earlier file?}
  P -- yes --> DUP[Duplicate → no money counted]
  P -- no --> DIFF{paid − expected}
  DIFF -- within ±₹1 --> MAT[Matched]
  DIFF -- less --> SH[Short paid → ticket]
  DIFF -- more --> EX[Excess paid → ticket, P3 below ₹10,000]
  END[After the last line] --> NR[Delivered COD orders not in the file<br/>→ Not remitted → ticket]
```

Each ticket's priority is P1 if the gap is ₹10,000 or more. If the order already has an open ticket for the same gap, no new ticket is raised.
