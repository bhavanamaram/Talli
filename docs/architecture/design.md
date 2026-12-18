# Proposed architecture

React → same-origin /api/v1 → Spring modular monolith → PostgreSQL.
Each feature owns its tables. Controllers validate DTOs and return Problem Details on errors.
Application services authorize and bound transactions. Repositories always require organization ID.
Keep posting rules and matching pure. Use versioned Flyway SQL and Hibernate validation.
Ordinary writes commit domain changes, audit and outbox together. A polling dispatcher
can later deliver to SQS. Deduplicate by event ID, retry transient errors with backoff,
dead-letter exhausted jobs and recheck tenant scope on execution. Start with an in-process
worker. Separate ECS tasks only when queue latency warrants independent scaling.
Private S3 objects require authorized short-lived links. Future Terraform targets RDS,
ECS and CloudWatch after cost review.

## Delivery order

0. Prove migration, readiness and Vite proxy with no business data.
1. Agree identity and API contracts, migrate tenants, then invitations and switching.
Gate on concurrent invitation redemption, revoked access and cross-tenant denial tests.
2. Build posting and reversal tests first, then transactions, receipts, reimbursement
payment, dues allocations, budgets and persisted dashboard totals. Verify concurrent retries.
3. Stage CSV/XLSX with provenance and preview. Normalize, block candidates by amount/date,
score and solve one-to-one assignment with unmatched options. Require human confirmation.
Benchmark against labeled synthetic data before setting thresholds.
4. Add CI gates, containers, monitoring, private storage, queues and restore drills.
5. Validate handoff exports, accessibility and retention with authorized pilots.
