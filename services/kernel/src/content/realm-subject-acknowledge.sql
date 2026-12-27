-- Recheck the placement and exact native mutation. A racing commit replaces
-- the ticket even when the opening returns to its previous revision.
WITH placement AS MATERIALIZED (
  SELECT singleton FROM core.partition_coverage
  WHERE singleton AND generation = :placement::uuid FOR SHARE
)
DELETE FROM content.realm_subject_pending
WHERE route = :route::integer AND thread_id = :thread_id::uuid AND ticket = :ticket::uuid
  AND realm_id = :realm_id::uuid AND board_id = :board_id::uuid AND EXISTS (SELECT 1 FROM placement);
