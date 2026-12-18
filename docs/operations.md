# Talli operations and security review

## Release status

The production configuration is unprovisioned. Use fictional records until
privacy review, approval, staging tests and recovery drills are complete.
No workflow applies Terraform. Publishing a container to ECR and provisioning
infrastructure each require prior authorization.

## Processing guarantees

The import API validates and stages up to 1,000 rows synchronously. The same
transaction writes a queued run. A worker performs matching asynchronously.
The run ID is both the outbox key and the entire message body. Local mode
polls PostgreSQL. Cloud mode uses [standard SQS delivery](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html).
Delivery can repeat. Reconciliation only creates proposals. Money moves
through separate authorized financial operations.

- A publisher leases a due row for 60 seconds. An interrupted send becomes
  eligible again. If the queue is unavailable, jobs remain in PostgreSQL.
- A conditional claim increments the attempt. A ten-minute stale claim can
  be recovered. The worker locks the organization and checks the attempt
  again under a run lock. A superseded worker cannot finalize a later attempt.
- Proposal insertion, batch release, audit and completion commit together.
  A duplicate completed or cancelled delivery is acknowledged without another
  write. A busy or premature message remains unacknowledged.
- A transient error rolls back, then records a safe reason and schedules
  another attempt after 5 or 10 seconds. The worker acknowledges the previous
  delivery only after this durable handoff. Invalid configuration fails
  immediately. Three unsuccessful processing attempts exhaust the budget.
- Terminal failures publish the ID to the dead-letter queue. Malformed
  messages use SQS redrive after five receives. Retention is 14 days.
  Inspect the run, fix the cause, then use Matching settings to start a
  new run. Replaying a terminal ID will leave it terminal. Retain the audit
  trail. Do not insert links, clear attempts or manually edit ledger rows.

## Verification

Use Java 21, Maven, Node 24, Terraform 1.12.2 and a disposable PostgreSQL 17
instance. Set POSTGRES_USER and POSTGRES_PASSWORD for that instance. Point
RECOVERY_TEST_DB to a dedicated loopback JDBC database with no running worker.
The recovery test migrates and writes synthetic records there. It skips if
the variable is absent. Use a separate empty DB_URL for the API suites.

```sh
(cd backend && mvn -B clean verify)
(cd frontend && npm ci && npm run lint && npm run typecheck && npm test && npm run build)
(cd infrastructure/terraform && terraform init -backend=false -lockfile=readonly && terraform fmt -check && terraform validate && terraform test)
docker build -t talli:checked .
```

Run the README integration sequence, then run node e2e/status.mjs from
frontend. CI also scans source, dependencies and the image with Trivy.
Terraform tests mock AWS. SDK tests mock S3 and SQS. The local checks used
PGlite, a separate recovery database, Gitleaks, npm audit and actionlint.
Docker, hosted Actions, native PostgreSQL and AWS remain staging checks.

## Budget decision

Planning allowance for one low-traffic us-east-1 environment, 730 hours
per month, Linux x86, no free credits, one task and single-AZ PostgreSQL.
These are rounded USD estimates. Obtain a current account-specific quote in
the [AWS calculator](https://calculator.aws/) before approval.

| Component | Monthly allowance |
|---|---:|
| [Fargate](https://aws.amazon.com/fargate/pricing/) at 0.5 vCPU and 1 GiB | $18–22 |
| [Application Load Balancer](https://aws.amazon.com/elasticloadbalancing/pricing/) and light capacity usage | $17–23 |
| [Public IPv4](https://aws.amazon.com/vpc/pricing/) for two edge addresses and one task | $11–14 |
| [RDS PostgreSQL](https://aws.amazon.com/rds/postgresql/pricing/) db.t4g.micro and 20 GiB gp3 | $14–22 |
| [WAF](https://aws.amazon.com/waf/pricing/) with one rule | $6–8 |
| [CloudWatch](https://aws.amazon.com/cloudwatch/pricing/) metrics, alarms and light logging | $4–9 |
| S3 versions, SQS, ECR, Secrets Manager, DNS and light transfer | $4–12 |
| **Total per active environment** | **$74–110** |

A second continuously running environment roughly doubles the allowance.
Taxes, support, identity-provider fees, domain purchase, heavy traffic,
extra backup storage and private administrative connectivity are excluded.
A zero task count still incurs database, load balancer and other charges.
For a lower-cost internal demonstration, use the existing local PostgreSQL
Compose service, local document storage and database worker on an existing
machine. This avoids new AWS charges and provides no hosted availability.

## Approval and bootstrap

1. Require passing verify, infrastructure and scan jobs on protected main.
   Protect staging and production GitHub environments with independent
   reviewers and main-only deployments. Restrict the AWS OIDC trust to this
   repository, the chosen environment subject and sts.amazonaws.com audience.
   The publishing role needs ECR login and push to one repository only.
   Set environment variables PUBLISH_ROLE_ARN, AWS_REGION and ECR_REPOSITORY_URI.
   Pull requests receive no production credentials. A manual main dispatch
   can publish only the scanned artifact from that run. Record its digest.
2. Use distinct accounts or isolated encrypted, versioned and locked state
   per environment. Configure a private remote backend before a real init.
   Supply environment, region, hostname, certificate_arn, image (full ECR
   digest in the same account and region), oidc_issuer, oidc_client_id,
   oidc_secret_arn, app_db_secret_arn and alerts_topic_arn. Provide existing
   ACM, SNS and Secrets Manager references. The two application secrets
   contain raw strings. Never put their values in plans, variables or Git.
3. Record the owner, budget, release digest, network design and rollback
   decision. Only following approval set approved=true in a private variable
   file. Review a saved plan and apply that exact plan manually with
   activate_service=false. Protect saved plans as sensitive artifacts.
   The approval variable is a guardrail. IAM and reviewer controls enforce
   who may provision.
4. Bootstrap via an approved private admin connection. Temporarily allow
   only that admin security group to reach port 5432, then remove the rule.
   Use the RDS-managed administrator to create a login talli_app with the
   matching application secret, no administrative roles, CONNECT and CREATE
   on database talli and USAGE and CREATE on schema public for Flyway.
   Remove database CREATE after initial schema creation. The task never
   receives the master credential. Split migrations into a dedicated role
   before expanding privileges or onboarding sensitive records.
5. Configure DNS using the alias output. Register the HTTPS origin followed
   by /login/oauth2/code/talli with the managed issuer. Require verified
   email. Review a second plan with activate_service=true. Validate the
   certificate, session cookie, health, alerts, unauthorized cross-tenant
   downloads, S3 round-trip, duplicate delivery and interrupted runs with
   synthetic data in staging before considering production.
6. Roll back by restoring the previous approved image digest through a new
   reviewed plan. ECS also has deployment circuit-breaker rollback. Only
   roll back code across compatible schema versions. For data recovery,
   restore the seven-day RDS backup into an isolated instance and compare
   ledger totals, links and object versions before a controlled cutover.

## Monitoring and response

The public /api/v1/health probe checks database schema access. X-Request-ID
correlates requests with structured cloud logs. The application records
durations and status codes without request bodies, query strings or filenames.
Use the environment's CloudWatch namespace for request and error counts,
API, import and matching durations, and connection pool utilization.
Inspect queue age and visible backlog alongside queued database runs.
An empty SQS queue alone does not establish worker health.

SNS alerts cover no healthy target for three minutes, a five-minute error
rate above 2%, maximum API time above five seconds, pool use above 85%,
job failures, repeated delivery errors, over 20 visible jobs and any visible
dead letters. Confirm SNS subscriptions and test notifications. During an
outage inspect database availability, queue permissions and task logs before
restarting the task. Secret rotation requires a new task deployment.

## Security review and residual risks

- HTTPS terminates at the load balancer. A public task IP avoids NAT cost.
  Its security group accepts port 8093 only from the load balancer. That
  internal hop is HTTP. Use end-to-end TLS if required by the institution.
  RDS uses private subnets, storage encryption and [verified server TLS](https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/UsingWithRDS.SSL.html).
  Review and update the pinned CA bundle checksum when the bundle changes.
- The regional WAF limits sensitive paths per IP to 300 requests per five
  minutes. Test campus NAT traffic and tune before launch. Sampling is off.
  Sessions are in memory. Replacing the single task can require sign-in again.
  Single-AZ storage and one task are availability compromises.
- Organization and object checks precede receipt access. S3 uses UUID keys,
  conditional encrypted writes, public access blocks, TLS and versioning.
  The task can read and write bucket objects but cannot list or delete them.
  An S3 write followed by database rollback may leave an orphan. Compare
  inventory with document and batch IDs using a separate restricted operator
  role. Review retention holds and all versions before approved deletion.
  No automatic purge or malware scanner is included.
- Keep demo identity services outside the production image. Validate OIDC,
  backup restoration, log redaction and dependency scan findings in staging.
  Require privacy, consent, retention and export review before real records.
  This engineering review does not certify compliance.
