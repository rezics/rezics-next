-- migrate:up
-- Rank publication checks a whole allocation. The relay checks one original in one home.
-- Put both keys in the pending index so a relay does not read other homes' active writers.
CREATE INDEX identity_writer_pending_rank_home ON search.identity_writer
  (physical_target,incarnation,partition_no,original_id) WHERE writer_token IS NOT NULL;
DROP INDEX search.identity_writer_pending_rank_target;
ALTER INDEX search.identity_writer_pending_rank_home RENAME TO identity_writer_pending_rank_target;

-- migrate:down
CREATE INDEX identity_writer_pending_rank_allocation ON search.identity_writer
  (physical_target,incarnation) WHERE writer_token IS NOT NULL;
DROP INDEX search.identity_writer_pending_rank_target;
ALTER INDEX search.identity_writer_pending_rank_allocation RENAME TO identity_writer_pending_rank_target;
