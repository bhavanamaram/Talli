# Phase 1 HTTP contracts

All routes below use /api/v1. Start login at /oauth2/authorization/talli.
The server validates the OIDC identity and requires a verified email.
GET /me returns email, csrf, demo and organizations. Pass csrf in X-CSRF-TOKEN
on all mutations including POST /logout (204). Session cookies stay HTTP-only.
Use JSON bodies. Successful business requests return 200.

| Method and path | Body or response |
|---|---|
| GET /organizations | Active memberships as an array of id, name and role |
| POST /organizations | Send name (1–80 characters), receive organization UUID |
| GET /organizations/{org}/members | members and invitations arrays, filtered by role |
| POST /organizations/{org}/invitations | Send email and role, receive token once |
| DELETE /organizations/{org}/invitations/{id} | Revoke link |
| POST /invitations/accept | Send token, receive organization UUID |
| PATCH /organizations/{org}/members/{id} | Send role |
| DELETE /organizations/{org}/members/{id} | Deactivate membership |
| POST /organizations/{org}/transfer/{id} | Promote active successor and demote current owner to MEMBER |

IDs for member actions identify memberships, never user accounts.
Roles are OWNER, TREASURER, OFFICER, MEMBER and ADVISOR. Only transfer can grant
OWNER after creation. Only owners manage people or see the full roster.
Other roles see themselves. Financial grants remain future work.
Switching selects a workspace ID per browser tab, with server-side authorization
on each scoped request. Membership changes lock the organization row and append
audit events in the same transaction. Invitations store SHA-256 digests of random
256-bit tokens. Links use fragments and expire after seven days.

Expect 400 for invalid fields, 401 for unauthenticated reads, 403 for denied
permissions or CSRF, 404 for unknown or inaccessible resources, 409 for duplicates
and 429 above 40 mutations per session per calendar minute.
