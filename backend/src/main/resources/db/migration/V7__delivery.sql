-- The run itself is the outbox. next_send is a renewable publication lease.
ALTER TABLE talli.runs
 ADD attempts integer NOT NULL DEFAULT 0,
 ADD available_at timestamptz NOT NULL DEFAULT now(),
 ADD next_send timestamptz NOT NULL DEFAULT now(),
 ADD dead_sent boolean NOT NULL DEFAULT false;
CREATE INDEX pending_delivery ON talli.runs(next_send)
 WHERE state IN ('QUEUED','PROCESSING');
ALTER TABLE talli.import_batches ALTER COLUMN original DROP NOT NULL;
