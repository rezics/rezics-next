-- migrate:up
CREATE INDEX identity_writer_pending_rank_target ON search.identity_writer
  (physical_target,incarnation) WHERE writer_token IS NOT NULL;

-- migrate:down
DROP INDEX search.identity_writer_pending_rank_target;
