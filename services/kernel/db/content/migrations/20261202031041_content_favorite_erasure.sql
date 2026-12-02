-- migrate:up
ALTER TABLE content.account_erasure_progress DROP CONSTRAINT account_erasure_progress_phase_check;
ALTER TABLE content.account_erasure_progress ADD CONSTRAINT account_erasure_progress_phase_check
  CHECK (phase IN ('favorites','slow-mode','authored','knowledge','uploads','reactions','poll-ballots','moderation','notices','proof','complete'));

-- migrate:down
-- Forward only: removing the phase would skip outstanding private cleanup.
