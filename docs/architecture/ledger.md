# Proposed ledger contract

Use cash-basis reporting with separate obligations. Each entry stores organization,
effective date, description, counterparty, actor, source reference, posted timestamp,
USD currency and optional unique reversal_of FK. Lines store account, category where
applicable, side (debit or credit) and strictly positive BIGINT cents. Use exact decimal
parsing, reject fractional cents, use checked sums and serialize cents as integer strings.

Post atomically with at least two lines, distinct accounts and equal debit and credit
totals. Enforce at commit with deferred constraint triggers and prohibit mutation of
posted rows. Require active same-tenant accounts, USD and an open date. Scope unique
idempotency keys by tenant and operation, replay the original result for the same
payload and reject conflicting reuse. Lock source records and enforce unique posting
per source event. Reverse once with opposite lines on an explicit date, then rebook.
Include original and reversal on their respective dates.

| Event | Debit | Credit |
|---|---|---|
| Opening funds | Cash | Opening equity |
| Dues received | Cash | Dues revenue |
| Supplies paid | Supplies expense | Cash |
| Internal transfer | Destination cash | Source cash |
| Reimbursement approved | No posting | No posting |
| External reimbursement paid | Category expense | Cash |

Assets and expenses increase by debits less credits. Liabilities, equity and revenue
increase by credits less debits. For [start,end), report net revenue and net expenses
from period lines. Recorded cash sums all tracked cash asset movements before end,
including prior periods. Transfers net to zero across accounts. Display recorded cash
separately from projected cash (recorded less approved unpaid requests). Show submitted,
under-review and clarification totals separately. Reconstruct historical states from events.
Outstanding dues sum assessed less valid allocations per obligation. Lock payments and
obligations to prevent over-allocation. Dues owed do not increase recorded cash.
Budget use equals net category expenses divided by allocation for the period.
Show unbudgeted spending separately when allocation is zero.

Approval creates only an obligation. Use a version check on each transition.
Payment atomically creates or links one validated entry, marks paid and logs the event.
Reverse related allocations or reopen the obligation on payment reversal.
Matching an imported row to an existing cash line never posts again. Unmatched rows
require explicit posting approval. Reversing a match only unlinks evidence.

Example in cents: opening 10000, dues collected 3000, supplies 1200 and approved
unpaid 800 give recorded 11800 and projected 11000. Paying 800 makes both 11000.
Matching the payment leaves both unchanged.
