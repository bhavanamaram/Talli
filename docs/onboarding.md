# Your first month in Talli

Use fictional records in the demo. For the seeded example, choose **Continue to sign in**, select **leo@example.test**, then switch to **Robotics Society**. Look for the **Demo workspace** label. The demo issuer lets anyone on the device choose an identity.

## Set up a club

1. Create your organization and check the name in the switcher before every import. The creator becomes owner.
2. Open **Members** and invite the treasurer using their verified email address. Copy the invitation link and deliver it privately. Talli sends no invitation email. Revoke a mistaken invitation in **Invitations**.
3. In **Transactions**, add a cash account with its verified opening date and balance. Enter subsequent income and expenses once. Opening balances affect cash and are excluded from operating activity.
4. In **Budgets**, use consistent term names and inclusive dates across categories. Event and committee budgets may cover the same purchase. Avoid adding overlapping budget totals.

## Record and review

- Members save a reimbursement draft, attach a PDF, PNG or JPEG receipt up to 5 MiB, then submit. A reviewer starts review and can request details, reject or approve. Approval reserves funds. Record the actual payment once with its account, date and external reference. Talli does not send money.
- In **Membership dues**, assign a campaign, record partial or full payments and document waivers. A waiver clears the remaining obligation without adding cash.
- In **Reconciliation**, choose the account and upload a UTF-8 CSV or single-sheet XLSX without formulas. Keep each file within 1,000 rows and 5 MiB. Verify dates, signs and the column mapping. Confirm the preview, then compare suggestions with evidence. A high score still requires review. Resolve duplicate flags before confirming. A match links existing records and leaves cash unchanged.

## Close a term

Open **Reports** and select the needed section. Financial reports show all recorded activity. Academic terms use each distinct budget name and date range for the term, based on transaction posting dates. Add a dated budget if the term list is empty. Budget utilization uses the expense attribution rules described in the [finance guide](api/finance.md). Different time windows can produce different totals.

Owners and treasurers can download each section as CSV. Monetary fields contain integer US cents, so 1250 means $12.50. Import descriptions and references as text. Keep exports in approved private storage. Officers and advisors see activity, term summaries and budgets. Members use their individual dues and reimbursement views.

## Hand over responsibility

1. Refresh **Reports → Treasurer handoff**. Compare each account with its statement. Review approved amounts still to pay, submitted requests requiring action, unpaid dues, unresolved rows and prior budgets. Draft requests stay out of the summary.
2. Download **Handoff CSV** only if needed. Its section column identifies each group. A row containing only a timestamp and section means the section is empty.
3. The owner selects an active outgoing treasurer and an eligible successor, then confirms **Review change**. The successor receives the treasurer role and the outgoing treasurer becomes a member in the same update. Verify both roles under Members. Revoke unneeded invitations and remove departing members if appropriate.
4. To transfer ownership separately, the owner uses the key control in **Members**. The previous owner becomes a member immediately. Transfer bank, storage and other institutional permissions separately. Sign out and remove old local exports.
