# Finance workspace

All paths below are relative to /api/v1/organizations/{org}. Session and CSRF rules from the workspace API apply. Monetary fields are decimal strings of USD cents. Dates use YYYY-MM-DD. The upper input limit is 99999999999 cents. No action transfers money.

GET /finance returns the current user's membership ID, management flag, permitted records and attachment metadata. Owners and treasurers see the ledger and manage finances. Officers and advisors can view organization totals and budgets. All active members can view personal requests and dues. Only the submitter can add request receipts, submit, resubmit or cancel. A separate owner or treasurer must review and record payment.

POST /finance/{action} takes a JSON object and a UUID Idempotency-Key header. Repeating a successful write with the same actor, tenant, key and payload returns its original UUID. A mismatched retry returns 409. Services serialize changes with the organization row lock and commit audit history with financial records. A stale version, excess collection or invalid transition returns 409. Never reuse a key for a different action.

| Action | Fields |
|---|---|
| account | name, optional amount and opening day |
| entry | account, kind (Income or Expense), amount, day, memo, category, optional party, reference, event and committee |
| reverse | id and note for a manual or opening entry |
| request | memo, amount, category, day, optional event and committee |
| transition | id, current version, target state, note for clarification, reply or rejection |
| campaign | name, due, amount, members as comma or whitespace separated active member emails |
| collect | obligation id, account, day, amount and optional reference |
| waive | obligation id and note for remaining balance |
| budget | term, scope (Category, Event or Committee), category as allocation name, start, end, amount |
| amend | id, previous amount, new amount and note |

A PAID transition takes either account, day and external reference or an existing manual expense UUID in existing. The latter must be unreversed, unused, on or after the expense date and match the request amount, category, event and committee. Submitted requests can enter review, be rejected or be cancelled. Review can approve, reject or request information. Approval creates a commitment. Responding to a clarification resubmits. Paid and rejected records are terminal.

## Accounting rules

The immutable cash journal projects two opposite signed lines per entry through talli.ledger_lines. Positive is debit. The offset is equity for opening cash or an income or expense category. Corrections post an opposite entry. Linked payments cannot be manually reversed. Cash includes all activity through the selected end date. Income and expenses use the inclusive range. Projection deducts current unpaid approvals from current recorded cash. Outstanding dues exclude waived remainders. No bank balance is inferred.

Budget windows are inclusive, with overlapping allocations prohibited for the same dimension and name. Category, event and committee are separate views of the same spending. Never sum across those views. Budgets use the expense date for a reimbursement and the original date for a reversal. Cash flow uses posting-effective dates. Financial records are loaded as a scoped snapshot with client-side filtering and pagination for small organizations.

## Receipts

POST /documents/{target}?entry=false with multipart field file for a draft or clarification. Set entry=true for an entry. PDF, JPEG and PNG require the expected MIME and leading bytes and are limited to 5 MiB. GET /documents/{id} checks membership and ownership or manager rights again, then streams a no-store download. Local development stores bytes in PostgreSQL. Optional TALLI_BUCKET uses the AWS SDK credential and region chains and a private bucket. Keys are organization and document UUIDs. Keep public bucket access disabled. Never use demo accounts with external storage.

## Release boundaries

The local implementation does not scan malware, reconcile orphaned objects or automate retention and deletion. Receipt type checks do not establish that the entire document is safe. Do not accept real student data until storage lifecycle, privacy, security review and production access controls are complete. Native PostgreSQL race tests and S3 integration remain unverified. The dashboard shows unresolved statement rows for finance managers. Transfers, split postings, and corrections of settled dues or reimbursements need separate workflows.
