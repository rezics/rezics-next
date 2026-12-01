-- migrate:up
ALTER TABLE semantic.identity_epoch_job
  ADD COLUMN follows_hold uuid[],
  ADD CONSTRAINT identity_epoch_job_follows_hold_check
    CHECK (follows_hold IS NULL OR cardinality(follows_hold) BETWEEN 1 AND 40);

CREATE INDEX identity_epoch_job_active_follows_hold
  ON semantic.identity_epoch_job USING gin (follows_hold)
  WHERE follows_hold IS NOT NULL AND state IN ('preparing', 'pending', 'cancelling');

-- migrate:down
DROP INDEX semantic.identity_epoch_job_active_follows_hold;
ALTER TABLE semantic.identity_epoch_job DROP COLUMN follows_hold;
