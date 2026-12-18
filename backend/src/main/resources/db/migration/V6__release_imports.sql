-- Source IDs are reserved as soon as the user accepts the preview. Only a
-- successful worker transaction makes a batch available for cross-batch links.
ALTER TABLE talli.import_batches ADD COLUMN released boolean NOT NULL DEFAULT false;
UPDATE talli.import_batches b SET released=true WHERE EXISTS (
 SELECT 1 FROM talli.runs r WHERE r.org=b.org AND r.batch=b.id AND r.state='COMPLETED');
CREATE INDEX batch_by_org ON talli.import_batches(org,created DESC);
CREATE INDEX runs_by_batch ON talli.runs(org,batch,created DESC);
