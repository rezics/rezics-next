-- migrate:up
CREATE TABLE core.semantic_link_history_work (
  job_id uuid NOT NULL REFERENCES core.preference_history_job(job_id),
  locator bytea NOT NULL CHECK(octet_length(locator) = 14),
  next_attempt timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job_id, locator)
);
CREATE INDEX semantic_link_history_work_due ON core.semantic_link_history_work(next_attempt,job_id,locator);

-- migrate:down
-- A queued account copy remains an outstanding native obligation.
