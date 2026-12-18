# Imports and reconciliation

Choose Robotics Society as leo@example.test, then open Reconciliation. The demo
November.csv includes equal amounts, a duplicate ID, an invalid date, unmatched
activity and a missing receipt. Try the circuit-board suggestion and the two dues
payments. The dashboard counts unresolved financial rows across batches.

## Data contract

All paths are relative to /api/v1/organizations/{org}. Owner and treasurer access
is checked on each request. Send the workspace CSRF token on mutations.

1. POST /imports as multipart with file and a JSON string named options. Include
   account UUID, source (Statement, Ledger, Payments, Reimbursements or Roster)
   and confirm=false. Inspect headers, sample and total. An identical SHA-256
   digest within an account opens the prior batch instead.
2. Repeat with columns, a map from field to unique zero-based column index.
   Financial rows require date, memo and amount. Optional keys are party,
   reference, direction and currency. Map party to email for a roster. Review
   rows and preview. A file-level issue blocks confirmation.
3. Resend the same file, mapping and preview with confirm=true. Changed validation
   results return 409. Valid rows are staged with their original file, ordinal,
   raw cell values, filename, uploader, account, mapping, digest and time. Excluded
   rows remain inspectable. IDs reserve a record within the account. Similarity
   flags preserve legitimate equal payments. Roster imports compare existing
   members and allow copying emails to a campaign. They never grant membership.
4. GET /imports lists batches. GET /imports/{batch} returns the latest run,
   rows, available targets, scored alternatives and decision history.
   POST /imports/{batch}/runs with the full configuration to recompute.
   POST /runs/{run}/cancel can cancel a queued run. The local worker claims
   durable queued records by conditional update, retries abandoned processing after
   ten minutes, and commits candidate creation, release and completion together.
   Parsing and initial staging are synchronous. Transient failures retry up to three total attempts. Terminal failures require a new run.
5. POST /review with run, external, decision, targets (array of UUIDs), and
   note (up to 500 characters). CONFIRM requires equal signed totals, supports
   up to 20 whole targets for a split and requires a note to override a prior
   rejection. REJECT dismisses one candidate for that run. DUPLICATE and UNDO
   require a reason. An undo removes the active links and keeps history.
   Refresh before acting after another reviewer changes the batch.

All monetary inputs are USD. Use signed decimal amounts, optional thousands
separators and parentheses, or a direction column. Accepted dates are ISO and
US month/day/year. Use UTF-8 CSV or one values-only XLSX sheet with unique
headers. Limits are 5 MiB, 1,000 records, 64 columns and 1,000 characters per
cell. XLSX archives have additional expansion and entry-count limits. Map
source ID only when stable and unique for the account. A repeated source ID
excludes that row, even if its other fields differ. Equal dates, descriptions
and amounts alone trigger review. Use a corrected export for invalid rows.

## Matching and review

The default model uses a seven-day window, 70-point threshold and six-point
ambiguity margin. Scores include amount (45), date (15), description (20),
party (10), reference (8) and context (2). Jaro-Winkler compares normalized
text. Date and signed amount indexes limit candidates. Amounts within 10%
or one dollar, whichever is larger, can surface as discrepancies. Only equal
amounts qualify for automatic suggestions. Independent bipartite components
are solved separately with JGraphT. Inputs and ties are ordered by score and
IDs. Runs over 20,000 candidate pairs fail with a narrower-window recommendation.

Nothing is confirmed automatically. Linking a statement to an obligation
does not settle it. A subsequent full payment moves the evidence to its ledger
entry in the same transaction. Undo before waiving or partially paying linked
dues. Transfers pair opposite external rows on different accounts and resolve
or undo both sides together. They do not post cash movements. The unmatched
ledger list covers all account dates. New proposals require a new run after
changes to the ledger. The review UI uses the latest run. Prior runs and
review actions remain in the database.

## Synthetic evaluation

Run `mvn -Dtest=MatcherTest test` in backend. Seed 128 produces 550 external
rows, 500 internal records and 450 labeled one-to-one pairs. The fixture includes
date offsets, name errors, abbreviations, repeated amounts, missing records,
partial payments and indistinguishable purchases. IDs label ground truth,
including pairs whose observable data alone cannot resolve a tie.

| Method | Precision | Recall | F1 | Incorrect share of proposed links | Unmatched external |
|---|---:|---:|---:|---:|---:|
| Exact date, amount and normalized description | 99.15% | 77.33% | 86.89% | 0.85% | 36.18% |
| Greedy weighted | 95.05% | 98.22% | 96.61% | 4.95% | 15.45% |
| Maximum weight | 91.49% | 95.56% | 93.48% | 8.51% | 14.55% |

One Java 21 verification run scored 11,771 of 275,000 potential pairs (4.28%)
and took 106.04 ms for candidate generation, scoring and global selection.
Wall time varies. The baselines reuse the same candidate set. The global
objective maximizes summed similarity and can prefer extra weak edges. Greedy
had the best F1 here. The scores are heuristic and the fixture is synthetic.
Validate with independently labeled, authorized data before any pilot.

## Boundaries

The demo uses a local worker and temporary PGlite. Concurrent HTTP calls
exercise application behavior but cannot validate native PostgreSQL lock
semantics. Verify with PostgreSQL 17 before deployment. Restrict uploads to
fictional data until file retention, scanning, access review and operational
monitoring are in place. Raw bytes are stored in the local database. See the [operations guide](../operations.md) for the S3 and SQS configuration.
