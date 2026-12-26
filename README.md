# Talli

**A financial workspace for student organizations.** Talli helps treasurers track spending, reconcile bank statements and hand over the books when officers change.

[Run locally](#local-setup) · [Try the demo](docs/onboarding.md) · [Preview sign-in](docs/images/welcome.jpg) · [Explore the data model](docs/architecture/model.md) · [See test results](#verification)

![Robotics Society demo showing recorded cash, monthly cash flow and obligations](docs/images/overview.jpg)

The screenshots use fictional records. Talli records payments made outside the app. The project runs locally and has not been deployed to production.

## From statement to ledger

A treasurer imports a CSV or Excel statement, maps its columns and checks a preview. Talli flags potential duplicates and suggests matches against ledger entries, dues and approved reimbursements. The treasurer can inspect a score, split a payment, reject a suggestion or undo a decision. Confirming a match links evidence to a record without changing cash.

![Reconciliation queue with six unresolved rows, two suggestions and a confirmed match](docs/images/reconciliation.jpg)

### How matching performs

The [reproducible benchmark](docs/api/reconciliation.md#synthetic-evaluation) uses 550 synthetic statement rows, 500 internal records and 450 labeled matches. Candidate filtering reduced 275,000 possible pairs to 11,771 for scoring.

| Matching strategy | Precision | Recall | F1 |
| --- | ---: | ---: | ---: |
| Exact | 99.15% | 77.33% | 86.89% |
| Greedy weighted | 95.05% | 98.22% | 96.61% |
| Maximum weight | 91.49% | 95.56% | 93.48% |

The [matcher](backend/src/main/java/com/talli/reconciliation/Matcher.java) uses maximum-weight assignment to prevent two rows from claiming the same target. Maximizing total similarity can favor extra weak links. The greedy baseline achieved the best F1 on this fixture. Real-world accuracy remains unmeasured.

## Architecture

```mermaid
flowchart LR
    UI["React · TypeScript"] --> API["Spring Boot · Java 21"]
    API --> ID["OIDC identity provider"]
    API --> DB[("PostgreSQL · Flyway")]
    API -. cloud files .-> S3["Private S3 bucket"]
    DB -->|Durable runs| W["Matching worker"]
    W -->|Proposals and audit| DB
    W -. cloud delivery .-> Q["SQS and dead-letter queue"]
```

The API and worker run in one application. Local development uses PostgreSQL for both files and queued work. The [Terraform configuration](infrastructure/terraform) defines the AWS deployment path.

| Engineering problem | Implementation |
| --- | --- |
| A student belongs to multiple clubs | [Workspace authorization](backend/src/main/java/com/talli/organization/WorkspaceService.java) checks active membership and role for each organization. |
| An approved expense gets paid | [Ledger rules](docs/architecture/ledger.md) move the amount from committed to spent, with integer cents and an audit trail. |
| A worker stops mid-run | [Job recovery](backend/src/main/java/com/talli/organization/MatchWorker.java) uses expiring claims and conditional updates so retries can skip completed work. |
| Officers change mid-term | [Reports](backend/src/main/java/com/talli/organization/Reports.java) read a consistent snapshot. An owner can reassign both roles atomically and retain the ledger. |

## Further reading

- [Reconciliation guide and synthetic benchmark](docs/api/reconciliation.md)
- [Finance workflows and release boundaries](docs/api/finance.md)
- [Workspace API and permissions](docs/api/workspaces.md)
- [Architecture and prioritized backlog](docs/architecture/design.md)
- [Entity diagram and constraints](docs/architecture/model.md)
- [Ledger rules and worked example](docs/architecture/ledger.md)
- [Authorization and open decisions](docs/decisions/access.md)
- [Readiness contract](docs/api/health.md)

## Local setup

Use Docker Compose v2 with wait support, Java 21, Maven 3.9.11, Node 24.11.1
and npm 11.6.2. From the repository root in a POSIX shell, initialize once:

```sh
(umask 077 && printf 'POSTGRES_PASSWORD=%s\n' "$(openssl rand -hex 24)" > .env)
```

Keep this password for the lifetime of the local database volume.
For an isolated local demo, start the fictional identity provider from the root
in its own terminal with `node dev/issuer.mjs`. Anyone on this machine can select
any demo identity. Never expose it or connect it to a real database.

Start the database and backend in a second terminal:

```sh
docker compose up -d --wait db
export POSTGRES_PASSWORD="$(cut -d= -f2 .env)"
export OIDC_CLIENT_ID=demo OIDC_CLIENT_SECRET=local OIDC_ISSUER=http://127.0.0.1:9099
cd backend
mvn clean verify
java -jar target/talli-0.1.0-SNAPSHOT.jar
```

Compose binds PostgreSQL 17.12 to loopback port 5433. Flyway tracks migrations
in public and V1 creates talli. Qualify application tables with talli in future SQL.
In another terminal from the root:

```sh
cd frontend
npm ci
npm test
npm run build
npm run dev
```

Open http://127.0.0.1:5187 and check the status. Run
`curl -fsS http://127.0.0.1:5187/api/v1/health` to verify the proxy to port 8093.
Stop all foreground processes with Ctrl-C and run `docker compose down` from
the root. The named database volume persists.

## Verification

Local runs passed 13 backend tests, 13 frontend tests, seven authenticated API suites and two Terraform mock tests. The recovery test requires a separate disposable database. See the [test setup](docs/operations.md#verification) and [pilot measurements](docs/pilot.md) for conditions and limitations.

With the isolated demo running, use a fresh database and run these from frontend in order.

```sh
node e2e/finance.mjs
node e2e/budgets.mjs
node e2e/imports.mjs
node e2e/race.mjs
node e2e/allocations.mjs
node e2e/access.mjs
node e2e/reports.mjs
```

The first two scripts seed Robotics Society and exercise financial permissions,
receipt access, reversals, replay, review, payment, partial dues, waivers and budget
dimensions. Choose leo@example.test for the owner view or maya@example.test for
the member view. The imports script requires the example.xlsx generated by Maven tests. It seeds the November.csv reconciliation queue. The race script checks simultaneous confirmation attempts. The allocations suite checks splits, transfers, rosters and cross-file duplicates. The access and reports suites verify workspace permissions, financial totals and handoff.
The access suite creates Climbing Club and Film Club and tests three sessions. Sign in as
leo@example.test to switch between them. Use a fresh demo database for repeatable
fixtures. For the browser smoke test run `npx playwright install chromium` and
`node e2e/ui.mjs`. Tests write fictional data. Never run against shared services.

For managed OIDC use a separate database and configure OIDC_ISSUER, OIDC_CLIENT_ID,
OIDC_CLIENT_SECRET and APP_ORIGIN (no trailing slash). Register APP_ORIGIN followed
by /login/oauth2/code/talli. Require openid and email scopes and a verified email.
Sign-up belongs to the provider. Serve the UI and proxy /api, /oauth2 and
/login/oauth2 on one HTTPS origin. Enable secure session cookies in deployment.
Logout ends the local session only. No invitation email is sent.

## Decisions and limits

Spring Boot 4.1.4 manages Security, validation, JDBC and Flyway. JDBC keeps row
locks and conditional writes explicit. Jupiter 5.14.5 is pinned for unit tests.
The frontend uses React 19, strict TypeScript, Inter, Tailwind and Lucide.
A single workspace screen uses native forms and fetch. Revisit routing, queries,
JPA and OpenAPI before expanding reporting.

Local verification used a temporary PGlite socket with session-level Flyway locking
(SPRING_FLYWAY_POSTGRESQL_TRANSACTIONAL_LOCK=false). V1 through V7 migrated on a fresh
database. The Compose target remains PostgreSQL 17.12. Native concurrency tests,
managed-provider verification, cloud smoke tests and privacy review remain
outstanding before production use.

## Deployment and monitoring

Read the [operations guide and security review](docs/operations.md) for the job
delivery protocol, CI gates, budget, bootstrap, monitoring and rollback.
Local mode requires no cloud credentials. Leave TALLI_QUEUE, TALLI_DLQ,
TALLI_BUCKET and SPRING_PROFILES_ACTIVE unset for the demo.

## Reports and handoff

Start with the [onboarding guide](docs/onboarding.md), [privacy checklist](docs/privacy.md)
and [pilot validation plan](docs/pilot.md). Reports use one repeatable-read snapshot.
The organization reports endpoint returns summary sections for officers and advisors.
Only owners and treasurers receive the detailed sections. An owner can post outgoing
and incoming membership IDs to the organization handoff endpoint to change both roles
atomically. CSV files are generated locally from the displayed snapshot.

Run `node e2e/status.mjs` in frontend with Playwright Chromium installed after
the API suites to check sign-in, the overview, reconciliation and handoff downloads.
The script saves desktop and mobile screenshots in `frontend/screenshots/`.
GitHub Actions keeps them in the `demo-screens` artifact for seven days.
