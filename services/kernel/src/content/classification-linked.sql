-- Keep census authority, but scope the ordered revision to this original.
-- A link above the original's previous maximum may still be inside the board
-- ceiling. Include the last active key within that ceiling to catch it.
SELECT census.generation::text AS generation, census.unresolved::text AS unresolved,
       COALESCE(changes.continuation::text, '00000000-0000-0000-0000-000000000000') || '/' ||
       COALESCE(to_char(tail.thread_published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
                || '/' || tail.thread_id::text, '') AS revision
FROM content.realm_subject_generation census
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
WHERE census.route = :route::integer AND census.realm_id = :realm_id::uuid
  AND (changes.continuation IS NOT NULL OR tail.thread_id IS NULL)
LIMIT 1;
