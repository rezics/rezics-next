-- Only the control keys for this board matter. An absent ticket proves nothing
-- when the native database no longer covers every possible Thread home.
SELECT topology.ready AND NOT EXISTS (
         SELECT 1 FROM content.classification_pending WHERE board_id = :board_id::uuid
       ) AS ready,
       topology.generation::text || '/' || COALESCE((
         SELECT generation::text FROM content.classification_generation
         WHERE route = :route::integer AND board_id = :board_id::uuid
       ), '0') AS generation
FROM core.partition_coverage topology
WHERE topology.singleton LIMIT 1;
