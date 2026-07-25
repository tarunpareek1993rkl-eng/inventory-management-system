# Entity Relationship Diagram

Rendered with Mermaid (GitHub, VS Code and most Markdown viewers display it
directly).

## 1. Full model

```mermaid
erDiagram
    BRANCHES ||--o{ DRIVERS : "posted to"
    BRANCHES ||--o{ VEHICLES : "based at"
    BRANCHES ||--o{ HANDOVERS : "recorded at"
    BRANCHES ||--o{ ALLOCATIONS : "belongs to"
    BRANCHES ||--o{ PAYROLL_RUNS : "register for"
    BRANCHES ||--o{ DRIVER_TRANSFERS : "from / to"

    DRIVERS ||--o{ ALLOCATIONS : "holds vehicles through"
    DRIVERS ||--o{ HANDOVERS : "hands over / takes over"
    DRIVERS ||--o{ ADVANCES : "receives"
    DRIVERS ||--o{ FINES : "incurs"
    DRIVERS ||--o{ LEAVES : "takes"
    DRIVERS ||--o{ DRIVER_DOCUMENTS : "provides"
    DRIVERS ||--o{ DRIVER_TRANSFERS : "is transferred"
    DRIVERS ||--o{ PAYROLL_ITEMS : "is paid through"

    VEHICLES ||--o{ ALLOCATIONS : "is allocated in"
    VEHICLES ||--o{ HANDOVERS : "changes hands in"
    VEHICLES ||--o{ FINES : "is involved in"
    VEHICLES }o--|| DRIVERS : "current_driver_id"

    HANDOVERS ||--o{ ALLOCATIONS : "opens"
    HANDOVERS ||--o{ ALLOCATIONS : "closes"

    ADVANCES ||--o{ ADVANCE_RECOVERIES : "is recovered by"
    FINES ||--o{ FINE_RECOVERIES : "is recovered by"

    PAYROLL_RUNS ||--o{ PAYROLL_ITEMS : "contains"
    PAYROLL_RUNS ||--o{ ADVANCE_RECOVERIES : "recovers"
    PAYROLL_RUNS ||--o{ FINE_RECOVERIES : "recovers"

    USERS ||--o{ USER_PERMISSIONS : "overrides"
    USERS ||--o{ AUDIT_LOGS : "acts in"
    USERS ||--o{ HANDOVERS : "enters"
    USERS ||--o{ PAYROLL_RUNS : "generates"
    USERS ||--o{ LEAVES : "approves"

    BRANCHES {
        int id PK
        string code UK
        string name
        int is_active
    }

    DRIVERS {
        int id PK
        string driver_code UK
        string name
        string mobile
        string aadhaar_no
        string pan_no
        string licence_no
        date licence_expiry
        date joining_date
        date leaving_date
        int branch_id FK
        string category
        real monthly_salary
        real per_day_salary
        string status
    }

    VEHICLES {
        int id PK
        string vehicle_no UK
        string vehicle_type
        string model
        string owner_name
        date insurance_expiry
        date fitness_expiry
        date permit_expiry
        date puc_expiry
        int branch_id FK
        int current_driver_id FK
        date current_driver_since
        string status
    }

    HANDOVERS {
        int id PK
        string txn_no UK
        date txn_date
        string txn_time
        int vehicle_id FK
        int old_driver_id FK
        int new_driver_id FK
        date handover_date
        date takeover_date
        string reason
    }

    ALLOCATIONS {
        int id PK
        int vehicle_id FK
        int driver_id FK
        date from_date
        date to_date
        int handover_id FK
        int close_handover_id FK
    }

    ADVANCES {
        int id PK
        string advance_no UK
        date advance_date
        int driver_id FK
        real amount
        string recovery_type
        real installment_amount
        real recovered_amount
        real balance
        string status
    }

    ADVANCE_RECOVERIES {
        int id PK
        int advance_id FK
        int run_id FK
        date recovery_date
        real amount
        string source
    }

    FINES {
        int id PK
        string fine_no UK
        date fine_date
        int driver_id FK
        int vehicle_id FK
        string reason
        real amount
        real recovered_amount
        string status
    }

    FINE_RECOVERIES {
        int id PK
        int fine_id FK
        int run_id FK
        date recovery_date
        real amount
    }

    LEAVES {
        int id PK
        int driver_id FK
        string leave_type
        date from_date
        date to_date
        real days
        string status
    }

    DRIVER_DOCUMENTS {
        int id PK
        int driver_id FK
        string doc_type
        string doc_number
        date issue_date
        date expiry_date
        string file_path
    }

    DRIVER_TRANSFERS {
        int id PK
        int driver_id FK
        int from_branch_id FK
        int to_branch_id FK
        date transfer_date
        string reason
    }

    PAYROLL_RUNS {
        int id PK
        int period_year
        int period_month
        int branch_id FK
        string status
        real total_net
        int total_drivers
    }

    PAYROLL_ITEMS {
        int id PK
        int run_id FK
        int driver_id FK
        int month_days
        real working_days
        real vehicle_days
        real paid_leave_days
        real unpaid_leave_days
        real salary_earned
        real advance_deduction
        real fine_deduction
        real net_salary
    }

    USERS {
        int id PK
        string username UK
        string full_name
        string role
        int is_active
    }

    USER_PERMISSIONS {
        int user_id PK
        string permission PK
        int allowed
    }

    AUDIT_LOGS {
        int id PK
        int user_id FK
        string action
        string entity
        string entity_id
        datetime created_at
    }
```

## 2. How attendance and payroll are derived

Nothing about attendance is stored per day. The chain is:

```mermaid
flowchart LR
    H[Handover / takeover<br/>transaction] -->|opens and closes| A[Allocation periods<br/>driver + vehicle + from/to]
    A -->|projected onto a day grid| T[Attendance sheet<br/>cell = vehicle number]
    L[Approved leave] --> T
    T -->|vehicle days, paid and<br/>unpaid leave, absent days| P[Payroll item]
    S[Salary rules] --> P
    D[Driver salary] --> P
    ADV[Open advances] -->|instalment or full| P
    F[Pending fines] --> P
    P --> R[Salary register<br/>and salary slips]
```

Correcting a handover transaction therefore corrects the attendance sheet, the
salary register and every report at once - there is no second copy of the truth
to keep in step.

## 3. Allocation lifecycle

```mermaid
stateDiagram-v2
    [*] --> Open: handover creates the period<br/>(from_date = takeover date)
    Open --> Closed: a later handover sets to_date<br/>(= handover date)
    Open --> Closed: driver leaves or vehicle sold
    Closed --> Open: newest transaction reversed
    Closed --> [*]: kept forever as history
```

## 4. Payroll run lifecycle

```mermaid
stateDiagram-v2
    [*] --> DRAFT: generate
    DRAFT --> DRAFT: regenerate<br/>(reverses and re-applies recoveries)
    DRAFT --> [*]: delete<br/>(reverses recoveries)
    DRAFT --> FINALIZED: finalise<br/>(attendance for the period is locked)
    FINALIZED --> PAID: mark as paid
    FINALIZED --> DRAFT: re-open
    PAID --> DRAFT: re-open
```
