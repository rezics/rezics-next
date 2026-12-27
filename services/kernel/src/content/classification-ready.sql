-- One snapshot binds board coverage, the append frontier and both generations.
-- A proven strict append advances generation but preserves continuation.
SELECT topology.ready AND (board.generation IS NOT NULL OR NOT EXISTS (
         SELECT 1 FROM content.publication_policy_classification
         WHERE route = :route::integer AND board_id = :board_id::uuid
       )) AND NOT EXISTS (
         SELECT 1 FROM content.classification_pending WHERE board_id = :board_id::uuid
       ) AS ready,
       topology.generation::text || '/' || COALESCE(board.generation::text, '0') AS generation,
       topology.generation::text || '/' || COALESCE(board.continuation::text,
         '00000000-0000-0000-0000-000000000000') AS continuation,
       to_char(board.high_published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS high_time,
       board.high_thread_id
FROM core.partition_coverage topology
LEFT JOIN content.classification_generation board
  ON board.route = :route::integer AND board.board_id = :board_id::uuid
WHERE topology.singleton LIMIT 1;
