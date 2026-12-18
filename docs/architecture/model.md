# Proposed data model

V1 creates the schema. V2 implements identity, organizations, memberships, invitations and audit events. See the migration for physical names. Diagram edges represent required child-to-parent
foreign keys unless optional. Organization ownership is implicit throughout.

```mermaid
erDiagram
  users ||--o{ memberships : holds
  organizations ||--|{ memberships : grants
  memberships ||--o{ invitations : issues
  organizations ||--o{ academic_terms : defines
  organizations ||--o{ financial_accounts : tracks
  organizations ||--o{ categories : defines
  memberships ||--o{ ledger_entries : records
  ledger_entries ||--|{ ledger_lines : contains
  financial_accounts ||--o{ ledger_lines : receives
  categories o|--o{ ledger_lines : classifies
  memberships ||--o{ reimbursement_requests : files
  reimbursement_requests ||--o{ reimbursement_events : accumulates
  ledger_entries o|--o| reimbursement_requests : settles
  memberships ||--o{ documents : uploads
  documents ||--o{ receipt_links : supports
  reimbursement_requests o|--o{ receipt_links : attaches
  ledger_entries o|--o{ receipt_links : attaches
  academic_terms ||--o{ dues_campaigns : scopes
  dues_campaigns ||--o{ dues_obligations : assigns
  memberships ||--o{ dues_obligations : owes
  dues_obligations ||--o{ payment_allocations : receives
  ledger_lines ||--o{ payment_allocations : funds
  academic_terms ||--o{ budgets : scopes
  budgets ||--o{ budget_allocations : divides
  categories ||--o{ budget_allocations : groups
  documents ||--o{ import_batches : supplies
  financial_accounts ||--o{ import_batches : targets
  import_batches ||--o{ external_transactions : stages
  import_batches ||--o{ reconciliation_runs : triggers
  reconciliation_runs ||--o{ match_candidates : scores
  external_transactions ||--o{ match_candidates : proposes
  ledger_lines ||--o{ match_candidates : compares
  match_candidates ||--o{ reconciliation_matches : confirms
  organizations ||--o{ audit_events : logs
  organizations ||--o{ outbox_events : queues
```

All IDs are UUID primary keys. Except users and organizations, require organization_id
referencing organizations plus UNIQUE(organization_id,id). Use both columns in all
tenant FKs and prefix indexes with organization_id. Index referencing columns, entries
by (effective_date,id), requests by (state,updated_at), external rows by
(batch_id,transaction_date,amount_cents), audit by (occurred_at,id) and pending outbox by next_attempt_at.
Use date for effective dates and half-open term ranges, UTC timestamptz for events.

Global uniqueness covers identity (issuer,subject), invitation token digest and object key.
Within a tenant enforce unique membership per user, account code, campaign/member,
budget/category, batch/row number, run/external row/line, request/event sequence and
entry/line number. Receipt links require exactly one target. Preserve raw source hashes
and flag repeat imports. Enforce one active confirmed match per external row and per
cash line via partial unique indexes. Reversal retains the original decision and actor.

Restrict deletes. Archive accounts and categories, revoke memberships and invitations,
supersede budgets, append state events and audit records. Retain posting references
even after identity deactivation. Decide file and raw import expiry before pilots.
