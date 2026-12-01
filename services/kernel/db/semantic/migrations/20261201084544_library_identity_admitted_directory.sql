-- migrate:up
-- The cumulative page ordinal is unique even if competing turns see the same previous checkpoint.
CREATE UNIQUE INDEX identity_epoch_step_library_admitted_directory
  ON semantic.identity_epoch_step (partition_no,job_id,job_epoch,((frontier->'after'->>3)::numeric))
  WHERE step='library-private-follow-counts' AND state='more' AND version=1
    AND frontier->'after'->>0='library-prearm-directory';

-- migrate:down
DROP INDEX semantic.identity_epoch_step_library_admitted_directory;
