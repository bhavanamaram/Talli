CREATE TABLE talli.import_batches (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL REFERENCES talli.organizations,
 account uuid NOT NULL, actor uuid NOT NULL REFERENCES talli.users, filename text NOT NULL,
 source text NOT NULL, digest text NOT NULL, mapping text NOT NULL, original bytea NOT NULL,
 created timestamptz DEFAULT now(), UNIQUE(org,id), UNIQUE(org,account,digest),
 FOREIGN KEY(org,account) REFERENCES talli.accounts(org,id)
);
CREATE TABLE talli.external_rows (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,batch uuid NOT NULL,account uuid NOT NULL,
 ordinal int NOT NULL, raw text NOT NULL, day date, cents bigint, currency text NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 memo text NOT NULL, party text NOT NULL, reference text NOT NULL, fingerprint text NOT NULL,
 warning text NOT NULL, error text NOT NULL, UNIQUE(org,id), UNIQUE(org,batch,ordinal),
 FOREIGN KEY(org,batch) REFERENCES talli.import_batches(org,id), FOREIGN KEY(org,account) REFERENCES talli.accounts(org,id)
);
CREATE UNIQUE INDEX external_identity ON talli.external_rows(org,account,reference) WHERE reference<>'' AND error='';
CREATE INDEX external_similarity ON talli.external_rows(org,account,fingerprint) WHERE error='';
CREATE INDEX external_date ON talli.external_rows(org,account,day,cents);
CREATE TABLE talli.runs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,batch uuid NOT NULL,
 actor uuid NOT NULL REFERENCES talli.users,algorithm text NOT NULL,configuration text NOT NULL,
 state text NOT NULL DEFAULT 'QUEUED' CHECK(state IN ('QUEUED','PROCESSING','COMPLETED','FAILED','CANCELLED')),
 failure text,created timestamptz DEFAULT clock_timestamp(),started timestamptz,finished timestamptz,
 UNIQUE(org,id),FOREIGN KEY(org,batch) REFERENCES talli.import_batches(org,id)
);
CREATE INDEX queue ON talli.runs(state,created);
CREATE TABLE talli.candidates (
 org uuid NOT NULL,run uuid NOT NULL,external uuid NOT NULL,kind text NOT NULL,target uuid NOT NULL,
 score int NOT NULL,explanation text NOT NULL,suggested boolean NOT NULL,ambiguous boolean NOT NULL,
 PRIMARY KEY(org,run,external,kind,target),
 FOREIGN KEY(org,run) REFERENCES talli.runs(org,id),FOREIGN KEY(org,external) REFERENCES talli.external_rows(org,id)
);
CREATE TABLE talli.decisions (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),org uuid NOT NULL,run uuid NOT NULL,external uuid NOT NULL,
 kind text NOT NULL,target uuid NOT NULL,decision text NOT NULL CHECK(decision IN ('CONFIRM','REJECT','UNDO','DUPLICATE')),
 actor uuid NOT NULL REFERENCES talli.users,note text NOT NULL,created timestamptz NOT NULL DEFAULT clock_timestamp(),
 FOREIGN KEY(org,run) REFERENCES talli.runs(org,id),FOREIGN KEY(org,external) REFERENCES talli.external_rows(org,id)
);
CREATE TABLE talli.links (
 org uuid NOT NULL,external uuid NOT NULL,kind text NOT NULL,target uuid NOT NULL,decision uuid NOT NULL REFERENCES talli.decisions,
 PRIMARY KEY(org,external), UNIQUE(org,kind,target), FOREIGN KEY(org,external) REFERENCES talli.external_rows(org,id)
);
CREATE INDEX review_history ON talli.decisions(org,external,created);
ALTER TABLE talli.links DROP CONSTRAINT links_pkey;
ALTER TABLE talli.links ADD PRIMARY KEY(org,external,kind,target);
CREATE VIEW talli.match_targets AS
 SELECT e.org,e.account,e.id,'Ledger' AS kind,e.day,e.delta AS cents,e.memo,
 coalesce(u.email,e.party) AS party,e.reference,
 (e.kind='Expense' AND NOT EXISTS(SELECT 1 FROM talli.documents d WHERE d.org=e.org AND (d.entry=e.id OR d.request=r.id))) AS missing
 FROM talli.movements e
 LEFT JOIN talli.requests r ON r.org=e.org AND r.payment=e.id
 LEFT JOIN talli.memberships m ON e.org=m.org AND e.party=m.id::text AND e.source IN ('Dues','Reimbursement')
 LEFT JOIN talli.users u ON u.id=m.person
 WHERE e.kind<>'Opening' AND e.reversal IS NULL AND NOT EXISTS(SELECT 1 FROM talli.entries x WHERE x.org=e.org AND x.reversal=e.id)
 UNION ALL SELECT b.org,NULL,b.id,'Dues',b.due,b.amount-b.paid,b.name,u.email,'',false
 FROM talli.balances b JOIN talli.memberships m ON b.org=m.org AND b.member=m.id JOIN talli.users u ON m.person=u.id
 WHERE b.waiver IS NULL AND b.amount>b.paid
 UNION ALL SELECT r.org,NULL,r.id,'Reimbursement',r.day,-r.amount,r.memo,u.email,'',
 NOT EXISTS(SELECT 1 FROM talli.documents d WHERE d.org=r.org AND d.request=r.id)
 FROM talli.requests r JOIN talli.memberships m ON r.org=m.org AND r.member=m.id JOIN talli.users u ON m.person=u.id
 WHERE r.state='APPROVED';
