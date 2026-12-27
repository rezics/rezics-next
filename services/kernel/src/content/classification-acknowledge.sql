-- Only acknowledge under the placement that certified both active homes at
-- commit. A concurrent move leaves the source ticket for another live check.
WITH owner AS MATERIALIZED (
  SELECT singleton FROM core.partition_coverage
  WHERE singleton AND generation = :placement::uuid
  FOR SHARE
)
DELETE FROM content.classification_pending
WHERE route = :route::integer AND board_id = :board_id::uuid AND thread_id = :thread_id::uuid
  AND source AND ticket = :ticket::uuid AND EXISTS (SELECT 1 FROM owner);
