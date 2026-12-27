-- The board commit precedes this separate Thread-home acknowledgement.
WITH owner AS MATERIALIZED (
  SELECT partition_no FROM core.partition
  WHERE partition_no = (:route::integer >> 4) AND write_state = 'active' AND moved_to IS NULL
  FOR SHARE
)
DELETE FROM content.classification_pending
WHERE route = :route::integer AND board_id = :board_id::uuid AND thread_id = :thread_id::uuid
  AND source AND ticket = :ticket::uuid AND EXISTS (SELECT 1 FROM owner);
