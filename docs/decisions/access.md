# Proposed access policy

Authenticate before resolving any tenant. A central service takes the verified user,
organization, action and resource. Load active membership on each request, resolve
the resource within that organization, then require a grant and any ownership or
assignment predicate. Deny by default. Return 401 for unauthenticated callers,
404 for inaccessible tenants or foreign objects and 403 for insufficient local grants.
Repeat enforcement for report downloads, receipt URLs and worker operations.

| Role | Grants |
|---|---|
| Member | Submit and view own requests, attach own receipts, read own dues and payments |
| Officer | Summaries, assigned budgets and reports, configured approvals only |
| Advisor | Designated reviews and financial reports |
| Treasurer | Accounts, transactions, reimbursements, dues, budgets, imports, reconciliation and report exports |
| Owner | All financial actions plus settings, invitations, removal, roles and transfer |

Propose one role per active membership with self-service for all student roles.
Disallow self-approval pending a decision on single-officer organizations.
Lock the organization for ownership changes. Require an active successor and atomically
swap roles with an audit event. Enforce at most one active owner with a partial unique
index and at least one at commit. Reject removal of the sole owner.
Bind invitations to a verified email, role, organization and expiring single-use token
digest. Redeem under lock. Invitations cannot confer ownership. Test guessed IDs,
stale sessions, duplicate redemption, role changes and concurrent ownership transfer.

Open before Phase 1: identity provider, session lifetime and advisor self-service.
Before Phase 2: confirm cash basis, organization timezone, closed-term corrections,
partial payments and whether clarification can return directly to review.
Before imports: decide retention periods, split matches and reviewer thresholds.
