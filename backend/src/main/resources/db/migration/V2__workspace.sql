CREATE TABLE talli.users (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 issuer text NOT NULL, subject text NOT NULL, email text NOT NULL,
 UNIQUE(issuer,subject)
);
CREATE TABLE talli.organizations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name varchar(80) NOT NULL CHECK(trim(name)<>''),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE talli.memberships (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 org uuid NOT NULL REFERENCES talli.organizations,
 person uuid NOT NULL REFERENCES talli.users,
 role text NOT NULL CHECK(role IN ('OWNER','TREASURER','OFFICER','MEMBER','ADVISOR')),
 active boolean NOT NULL DEFAULT true, UNIQUE(org,person), UNIQUE(org,id)
);
CREATE UNIQUE INDEX sole_owner ON talli.memberships(org) WHERE role='OWNER' AND active;
CREATE INDEX workspaces ON talli.memberships(person,active);
CREATE TABLE talli.invitations (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES talli.organizations,
 inviter uuid NOT NULL, email varchar(254) NOT NULL,
 role text NOT NULL CHECK(role IN ('TREASURER','OFFICER','MEMBER','ADVISOR')),
 digest text UNIQUE NOT NULL, expires timestamptz NOT NULL DEFAULT now()+interval '7 days',
 closed text CHECK(closed IN ('USED','REVOKED')), FOREIGN KEY(org,inviter) REFERENCES talli.memberships(org,id)
);
CREATE INDEX pending ON talli.invitations(org,expires) WHERE closed IS NULL;
CREATE TABLE talli.audit_events (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES talli.organizations,
 actor uuid NOT NULL REFERENCES talli.users, action text NOT NULL, entity text NOT NULL,
 target uuid NOT NULL, detail text NOT NULL, occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 correlation uuid NOT NULL DEFAULT gen_random_uuid()
);
CREATE INDEX timeline ON talli.audit_events(org,occurred_at);
