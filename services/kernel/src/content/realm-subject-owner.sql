-- The source, policy and candidate owner must still share the placement
-- observed with the native opening. An unrelated quarantined home can wait.
SELECT work.edited FROM content.realm_subject_pending work
JOIN core.partition origin ON origin.partition_no = (:route::integer >> 4)
JOIN core.partition destination ON destination.partition_no = (:realm_route::integer >> 4)
JOIN core.partition policy ON policy.partition_no = (:board_route::integer >> 4)
CROSS JOIN core.partition_coverage placement
WHERE work.route = :route::integer AND work.thread_id = :thread_id::uuid AND work.ticket = :ticket::uuid
  AND work.realm_id = :realm_id::uuid AND work.board_id = :board_id::uuid
  AND placement.singleton AND placement.generation = :placement::uuid
  AND origin.write_state = 'active' AND origin.moved_to IS NULL
  AND destination.write_state = 'active' AND destination.moved_to IS NULL
  AND policy.write_state = 'active' AND policy.moved_to IS NULL
  AND origin.node COLLATE "C" = destination.node COLLATE "C"
  AND origin.node COLLATE "C" = policy.node COLLATE "C"
LIMIT 1;
