-- Fence moves for both routed owners. A receiver writes only at the board.
-- Lock the destination ticket before re-reading the Thread in the next statement.
WITH owner AS MATERIALIZED (
  SELECT policy.realm_id, topology.generation AS placement,
         (SELECT ticket FROM content.classification_pending
          WHERE route = :thread_route::integer AND board_id = :board_id::uuid
            AND thread_id = :thread_id::uuid AND source) AS source_ticket
  FROM content.publication_policy policy
  JOIN core.partition home ON home.partition_no = (:route::integer >> 4)
  JOIN core.partition origin ON origin.partition_no = (:thread_route::integer >> 4)
  CROSS JOIN core.partition_coverage topology
  -- After waiting on a move, the locked control must still describe this statement's home rows.
  WHERE topology.singleton AND topology.generation = (SELECT generation FROM core.partition_coverage WHERE singleton)
    AND home.node COLLATE "C" = origin.node COLLATE "C"
    AND home.write_state = 'active' AND home.moved_to IS NULL
    AND origin.write_state = 'active' AND origin.moved_to IS NULL
    AND policy.route = :route::integer AND policy.board_id = :board_id::uuid
    AND policy.purpose = 'discussion' AND policy.realm_id IS NOT NULL
  FOR SHARE OF topology
), claimed AS (
  INSERT INTO content.classification_pending AS work (route, board_id, thread_id, source)
  SELECT :route::integer, :board_id::uuid, :thread_id::uuid, false
  FROM owner
  WHERE source_ticket IS NOT NULL OR EXISTS (
    SELECT 1 FROM content.classification_pending
    WHERE route = :route::integer AND board_id = :board_id::uuid AND thread_id = :thread_id::uuid AND NOT source
  )
  ON CONFLICT (route, board_id, thread_id, source) DO UPDATE SET dirty = work.dirty
  RETURNING thread_id
)
SELECT realm_id, source_ticket, placement FROM owner WHERE EXISTS (SELECT 1 FROM claimed) LIMIT 1;
