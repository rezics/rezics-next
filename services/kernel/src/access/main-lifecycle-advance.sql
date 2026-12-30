-- A delayed page cannot overwrite a newer checkpoint or cross a Main move.
-- Re-reading a new Platform epoch begins at zero and still compares against
-- the previously installed epoch and revision in this one transaction.
WITH home AS MATERIALIZED (
  SELECT epoch FROM core.partition
  WHERE partition_no = :partition_no::integer AND epoch = :home_epoch::integer AND write_state = 'active'
  FOR SHARE
)
INSERT INTO access.main_lifecycle_checkpoint AS c (partition_no, source_epoch, revision)
SELECT :partition_no, :source_epoch::integer, :revision::bigint
FROM home
WHERE :before_epoch::integer = 0 OR EXISTS (
  SELECT FROM access.main_lifecycle_checkpoint
  WHERE partition_no = :partition_no AND source_epoch = :before_epoch AND revision = :before_revision::bigint
)
ON CONFLICT (partition_no) DO UPDATE
SET source_epoch = excluded.source_epoch, revision = excluded.revision
WHERE c.source_epoch = :before_epoch AND c.revision = :before_revision
  AND (excluded.source_epoch, excluded.revision) > (c.source_epoch, c.revision);
