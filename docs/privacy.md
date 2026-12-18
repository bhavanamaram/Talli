# Pilot privacy and data handling

## Before enrollment

Use synthetic records only until an authorized sponsor and participating organization document the purpose, adult participants, voluntary consent, approved fields, access holders, incident contact, withdrawal process and retention dates. Confirm institutional requirements before any real records or participation by minors. Keep demos in a separate environment. Never collect banking credentials, full card numbers, government identifiers or unrelated student information.

## Data inventory and access

| Record | Purpose and handling |
|---|---|
| Identity provider, subject, verified email, memberships and invitations | Authentication and workspace permissions. The identity provider controls its own account. Talli stores invitation token digests. |
| Ledger entries, dues, reimbursements, budgets and review decisions | Financial history and officer continuity. Limit notes to necessary facts. Owners and treasurers have financial access. |
| Receipts and original statements | Verification and provenance. Redact unnecessary fields before uploading. The original file and source rows may retain unmapped columns. |
| Audit events and operational logs | Accountability and troubleshooting. Share request IDs for support. Never paste receipts or statements into issue trackers. |
| CSV downloads | Copies controlled by the recipient. Limit distribution, encrypt storage, record recipients and dispose of copies under the agreed schedule. |

Authorization is scoped to the current organization. Ordinary members can view their own claims and dues. Officers and advisors also see aggregate reports and permitted budgets. Reports exclude receipt bytes. Reimbursement status and dues exports can identify individuals. Review raw category labels for personal information before sharing aggregate views.

## Removal, retention and deletion

- Removing membership blocks subsequent workspace access. Role changes apply on subsequent authorized requests. A page already open or a previously saved export may still show old data.
- For an account request, verify identity, transfer any sole ownership, remove memberships and revoke invitations. Handle identity-provider deletion separately. Account erasure is a manual operator process. There is no self-service hard deletion.
- For organization closure, verify the owner's request and authority, export the required records, suspend access through the operator, and inventory database records, attachments, object versions, backups and downloaded copies. No automated organization purge exists.
- Record the institution's financial retention period and legal holds before enrollment. Preserve required ledger and audit history. Correct ledger errors with documented reversals. At expiry, an authorized operator reviews deletion or de-identification, verifies completion and records exceptions. No financial deletion timer runs by default.
- The proposed cloud configuration retains database backups for seven days and application logs for 30 days. Versioned objects require explicit cleanup. Local Compose data persists until removed. Apply the deletion register again after a restore.
- A report CSV covers a financial section. It is not a complete personal data export. For a broader request, have the designated operator verify scope, redact other people's data and deliver the approved extract securely.

For suspected disclosure, stop the affected workflow, restrict access, preserve minimal audit evidence and contact the designated sponsor. Track the affected records, required notifications and remediation. Practice export, recovery and deletion before accepting real data. See [operations](operations.md) for deployment limits and controls.
