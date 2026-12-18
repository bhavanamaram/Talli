# Pilot validation plan

## Current evidence

No participating organizations, real financial records or human feedback are represented by these tests. The [privacy checklist](privacy.md) and [deployment review](operations.md) must be completed before enrollment.

Run the README's seven Playwright API suites in order on a fresh disposable database. The final suite compares activity, balance totals, budget history, term boundaries and unresolved counts with the seeded workspace. It exercises invalid cross-organization succession, rollback, replay, outgoing access and ownership history in a separate synthetic organization.

On an ARM64 Mac running Java 21, Node 24 and a local PGlite socket with a two-connection pool, a single sequential client queried the seeded Robotics Society report through the Vite proxy. After one warm-up request, 20 authenticated reads had a median of 5.38 ms and a nearest-rank p95 of 7.20 ms. The timer includes HTTP and JSON decoding. This small fixture and loopback connection do not predict hosted latency. Reproduce with frontend/e2e/reports.mjs after seeding. See the [matching benchmark](api/reconciliation.md) for a separate synthetic evaluation.

## Session protocol

1. Invite a consenting adult representative through an approved channel. Explain that participation is optional. Record permission separately from test notes. Agree a deletion date and withdrawal contact.
2. Start with a fictional statement. Ask the participant to invite a member, review a claim, record an external payment, assign dues, reconcile an import, find unpaid balances and explain a handoff. Avoid coaching until they request help.
3. Compare the same task with the organization's current method. Alternate which method is tried first. Record completion time, errors, help requests and whether the participant correctly understood recorded cash and outstanding commitments.
4. Ask which decision was hardest, what they would double-check before handing off and which step they would change. Request permission before quoting anyone. Stop on withdrawal or unexpected personal data.
5. Record findings privately using a session code, role, task, outcome, elapsed seconds, observed issue, severity, proposed improvement and retest date. Keep names, source files and raw feedback outside this repository.

## Measurement

Count distinct consenting organizations and active users by role within an explicit window. Count unique claims, imported rows and confirmed rows by stable ID. Exclude retries and demos. Report throughput as accepted rows per elapsed second and matching runtime separately. Compare proposals against independently labeled matches and report the label count, precision, recall and share requiring manual intervention. Compare paired task times before claiming savings. Track the specification's three-to-five organizations and 100 authorized records as targets only.
