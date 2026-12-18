CREATE TABLE talli.accounts(
 org uuid REFERENCES talli.organizations NOT NULL,id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
 name text NOT NULL, UNIQUE(org,name), UNIQUE(org,id));
CREATE TABLE talli.entries(
 org uuid REFERENCES talli.organizations NOT NULL,id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
 account uuid NOT NULL, kind text NOT NULL CHECK(kind IN ('Opening','Income','Expense')),
 amount bigint NOT NULL CHECK(amount BETWEEN 1 AND 99999999999),
 currency text NOT NULL DEFAULT 'USD' CHECK(currency='USD'),
 day date NOT NULL, memo text NOT NULL, category text NOT NULL, party text NOT NULL,
 reference text NOT NULL, source text NOT NULL, reversal uuid, actor uuid NOT NULL REFERENCES talli.users,
 posted timestamptz NOT NULL DEFAULT clock_timestamp(), UNIQUE(org,id), UNIQUE(org,reversal),
 FOREIGN KEY(org,account) REFERENCES talli.accounts(org,id),
 FOREIGN KEY(org,reversal) REFERENCES talli.entries(org,id));
CREATE INDEX history ON talli.entries(org,day,posted);
CREATE VIEW talli.movements AS SELECT *,amount*(CASE WHEN kind='Expense' THEN -1 ELSE 1 END)
 *(CASE WHEN reversal IS NULL THEN 1 ELSE -1 END) AS delta FROM talli.entries;
CREATE VIEW talli.ledger_lines AS
 SELECT org,id AS entry,'Cash/'||account AS account,delta AS debit_minus_credit FROM talli.movements
 UNION ALL SELECT org,id,CASE kind WHEN 'Opening' THEN 'Equity' ELSE kind||'/'||category END,-delta FROM talli.movements;
CREATE FUNCTION talli.immutable() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN RAISE EXCEPTION 'Posted entries are immutable'; END $$;
CREATE TRIGGER immutable BEFORE UPDATE OR DELETE ON talli.entries FOR EACH ROW EXECUTE FUNCTION talli.immutable();
CREATE TABLE talli.requests(
 org uuid NOT NULL,id uuid DEFAULT gen_random_uuid() PRIMARY KEY, member uuid NOT NULL,
 memo text NOT NULL, category text NOT NULL, event text NOT NULL, day date NOT NULL,
 amount bigint NOT NULL CHECK(amount>0), state text NOT NULL DEFAULT 'DRAFT',
 version int NOT NULL DEFAULT 0, payment uuid, UNIQUE(org,id), UNIQUE(org,payment),
 FOREIGN KEY(org,member) REFERENCES talli.memberships(org,id), FOREIGN KEY(org,payment) REFERENCES talli.entries(org,id));
CREATE TABLE talli.request_events(
 org uuid NOT NULL,request uuid NOT NULL,version int NOT NULL,state text NOT NULL,note text NOT NULL,
 actor uuid REFERENCES talli.users NOT NULL,at timestamptz DEFAULT clock_timestamp(),
 PRIMARY KEY(org,request,version), FOREIGN KEY(org,request) REFERENCES talli.requests(org,id));
CREATE TABLE talli.campaigns(
 org uuid NOT NULL REFERENCES talli.organizations,id uuid DEFAULT gen_random_uuid() PRIMARY KEY,
 name text NOT NULL,due date NOT NULL, amount bigint NOT NULL CHECK(amount>0), UNIQUE(org,id));
CREATE TABLE talli.dues(
 org uuid NOT NULL,id uuid DEFAULT gen_random_uuid() PRIMARY KEY,campaign uuid NOT NULL,
 member uuid NOT NULL,waiver text, UNIQUE(org,id), UNIQUE(org,campaign,member),
 FOREIGN KEY(org,campaign) REFERENCES talli.campaigns(org,id), FOREIGN KEY(org,member) REFERENCES talli.memberships(org,id));
CREATE TABLE talli.allocations(
 org uuid NOT NULL,obligation uuid NOT NULL,entry uuid PRIMARY KEY,
 FOREIGN KEY(org,obligation) REFERENCES talli.dues(org,id), FOREIGN KEY(org,entry) REFERENCES talli.entries(org,id));
CREATE VIEW talli.balances AS SELECT d.*,c.name,c.amount,c.due,
 coalesce((SELECT sum(e.amount) FROM talli.allocations a JOIN talli.entries e ON e.org=a.org AND e.id=a.entry
 WHERE a.org=d.org AND a.obligation=d.id),0)::bigint AS paid
 FROM talli.dues d JOIN talli.campaigns c ON c.org=d.org AND c.id=d.campaign;
CREATE TABLE talli.budgets(
 org uuid NOT NULL REFERENCES talli.organizations,id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 term text NOT NULL, category text NOT NULL, start_day date NOT NULL, end_day date NOT NULL,
 amount bigint NOT NULL CHECK(amount>0), CHECK(end_day>=start_day), UNIQUE(org,id));
CREATE TABLE talli.documents(
 org uuid NOT NULL,id uuid PRIMARY KEY DEFAULT gen_random_uuid(),request uuid,entry uuid,
 mime text NOT NULL,body bytea, created timestamptz DEFAULT now(),CHECK(num_nonnulls(request,entry)=1),
 FOREIGN KEY(org,request) REFERENCES talli.requests(org,id), FOREIGN KEY(org,entry) REFERENCES talli.entries(org,id));
CREATE TABLE talli.operations(
 org uuid REFERENCES talli.organizations, actor uuid REFERENCES talli.users, key uuid, payload text NOT NULL,
 result uuid NOT NULL, PRIMARY KEY(org,actor,key));
