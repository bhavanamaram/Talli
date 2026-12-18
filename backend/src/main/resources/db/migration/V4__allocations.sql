ALTER TABLE talli.requests ADD COLUMN committee text NOT NULL DEFAULT '';
ALTER TABLE talli.budgets ADD COLUMN scope text NOT NULL DEFAULT 'Category'
 CHECK(scope IN ('Category','Event','Committee'));
CREATE TABLE talli.expense_tags(
 org uuid NOT NULL, entry uuid PRIMARY KEY,event text NOT NULL,committee text NOT NULL,
 FOREIGN KEY(org,entry) REFERENCES talli.entries(org,id));
CREATE TABLE talli.amendments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), org uuid NOT NULL, budget uuid NOT NULL,
 actor uuid NOT NULL REFERENCES talli.users, previous bigint NOT NULL, updated bigint NOT NULL,
 reason text NOT NULL, created timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(org,budget) REFERENCES talli.budgets(org,id));
CREATE INDEX request_queue ON talli.requests(org,state,day);
CREATE INDEX due_member ON talli.dues(org,member);
CREATE INDEX budget_window ON talli.budgets(org,scope,start_day,end_day);
CREATE INDEX request_documents ON talli.documents(org,request);
CREATE INDEX entry_documents ON talli.documents(org,entry);
CREATE INDEX applied ON talli.allocations(org,obligation);
CREATE UNIQUE INDEX one_external_payment ON talli.entries(org,account,reference)
 WHERE source='Reimbursement';
