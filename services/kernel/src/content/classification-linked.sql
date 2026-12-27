-- Keep census authority, but scope the ordered revision to this original.
-- A link above the original's previous maximum may still be inside the board
-- ceiling. Include the last active key within that ceiling to catch it.
-- Always observe native edits, even if there is no census and the driver
-- must be the choices. Appends are already fenced by the board high key.
WITH edits AS MATERIALIZED (
  SELECT ticket, published_at, thread_id FROM content.realm_subject_pending
  WHERE realm_id = :realm_id::uuid AND board_id = :board_id::uuid AND edited
    AND (published_at, thread_id) <= (:through_time::timestamptz, :through_id::uuid)
  ORDER BY published_at, thread_id LIMIT 33
)
SELECT census.generation::text AS generation, census.unresolved::text AS unresolved,
       topology.generation::text AS placement,
       (SELECT count(*) <= 32 FROM edits) AS bounded,
       COALESCE(census.opening_changes::text, '00000000-0000-0000-0000-000000000000') || '/' ||
       COALESCE((SELECT string_agg(ticket::text, ',' ORDER BY published_at, thread_id) FROM edits), '') AS mutations,
       (changes.continuation IS NOT NULL OR tail.thread_id IS NULL) AND NOT EXISTS (
         SELECT 1 FROM content.realm_subject_pending
         WHERE realm_id = :realm_id::uuid AND board_id = :board_id::uuid
           AND (published_at, thread_id) <= (:through_time::timestamptz, :through_id::uuid)
       ) AS covered,
       COALESCE(changes.continuation::text, '00000000-0000-0000-0000-000000000000') || '/' ||
       COALESCE(to_char(tail.thread_published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
                || '/' || tail.thread_id::text, '') AS revision
FROM core.partition_coverage topology
LEFT JOIN content.realm_subject_generation census
  ON census.route = :route::integer AND census.realm_id = :realm_id::uuid
LEFT JOIN content.classification_link_generation changes
  ON changes.route = :route::integer AND changes.realm_id = :realm_id::uuid
 AND changes.board_id = :board_id::uuid AND changes.original_id = :subject_id::uuid
LEFT JOIN LATERAL (
  SELECT thread_published_at, thread_id FROM content.realm_subject_candidate
  WHERE route = :route::integer AND realm_id = :realm_id::uuid
    AND board_id = :board_id::uuid AND original_id = :subject_id::uuid
    AND active AND kind = 'discussion' AND thread_published_at IS NOT NULL
    AND (thread_published_at, thread_id) <= (:through_time::timestamptz, :through_id::uuid)
  ORDER BY thread_published_at DESC, thread_id DESC LIMIT 1
) tail ON true
WHERE topology.singleton AND topology.ready
LIMIT 1;
