-- migrate:up
CREATE TABLE content.community_poll_ballot_locator (
  route integer NOT NULL,
  account_id uuid NOT NULL,
  thread_id uuid NOT NULL,
  write_until timestamptz,
  PRIMARY KEY (route, account_id, thread_id),
  CHECK (route = get_byte(uuid_send(account_id), 10) * 256 + get_byte(uuid_send(account_id), 11)),
  CHECK (write_until IS NULL OR isfinite(write_until))
);

ALTER TABLE content.account_erasure_progress DROP CONSTRAINT account_erasure_progress_phase_check;
ALTER TABLE content.account_erasure_progress ADD CONSTRAINT account_erasure_progress_phase_check
  CHECK (phase IN ('slow-mode','authored','knowledge','uploads','reactions','poll-ballots','moderation','notices','proof','complete'));

-- migrate:down
-- Forward only: removing the locator or its unfinished phase would skip account cleanup.
