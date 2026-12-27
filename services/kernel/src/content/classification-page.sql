-- Apply the same inclusive publication ceiling inside every seek, before the limit.
-- Every group is necessary. Descendants and ANY are unions inside a group.
-- Read at most 13 keys per distinct choice, plus 13 for an eligible original Subject.
WITH selected AS MATERIALIZED (
  SELECT choice_id, group_id
  FROM unnest(:choices::uuid[], :groups::integer[]) AS selection(choice_id, group_id)
), candidates AS MATERIALIZED (
  SELECT selected.group_id, candidate.thread_id, candidate.published_at
  FROM selected
  CROSS JOIN LATERAL (
    (
      SELECT entry.thread_id, entry.published_at
      FROM content.publication_policy_choice entry
      WHERE NOT :ascending::boolean
        AND entry.route = :route::integer AND entry.board_id = :board_id::uuid
        AND entry.choice_id = selected.choice_id
        AND (entry.published_at, entry.thread_id) <= (:through_time::timestamptz, :through_id::uuid)
        AND (entry.published_at, entry.thread_id) < (:published_at::timestamptz, :thread_id::uuid)
      ORDER BY entry.published_at DESC, entry.thread_id DESC
      LIMIT :limit::integer
    )
    UNION ALL
    (
      SELECT entry.thread_id, entry.published_at
      FROM content.publication_policy_choice entry
      WHERE :ascending::boolean
        AND entry.route = :route::integer AND entry.board_id = :board_id::uuid
        AND entry.choice_id = selected.choice_id
        AND (entry.published_at, entry.thread_id) <= (:through_time::timestamptz, :through_id::uuid)
        AND (entry.published_at, entry.thread_id) > (:published_at::timestamptz, :thread_id::uuid)
      ORDER BY entry.published_at ASC, entry.thread_id ASC
      LIMIT :limit::integer
    )
  ) candidate
  UNION ALL
  (
    SELECT 0, entry.thread_id, entry.thread_published_at
    FROM content.realm_subject_candidate entry
    WHERE NOT :ascending::boolean AND :subject_id::nullable(uuid) IS NOT NULL
      AND entry.route = :route::integer AND entry.realm_id = :realm_id::uuid
      AND entry.board_id = :board_id::uuid AND entry.original_id = :subject_id::nullable(uuid)
      AND entry.active AND entry.kind = 'discussion' AND entry.thread_published_at IS NOT NULL
      AND (entry.thread_published_at, entry.thread_id) <= (:through_time::timestamptz, :through_id::uuid)
      AND (entry.thread_published_at, entry.thread_id) < (:published_at::timestamptz, :thread_id::uuid)
    ORDER BY entry.thread_published_at DESC, entry.thread_id DESC
    LIMIT :limit::integer
  )
  UNION ALL
  (
    SELECT 0, entry.thread_id, entry.thread_published_at
    FROM content.realm_subject_candidate entry
    WHERE :ascending::boolean AND :subject_id::nullable(uuid) IS NOT NULL
      AND entry.route = :route::integer AND entry.realm_id = :realm_id::uuid
      AND entry.board_id = :board_id::uuid AND entry.original_id = :subject_id::nullable(uuid)
      AND entry.active AND entry.kind = 'discussion' AND entry.thread_published_at IS NOT NULL
      AND (entry.thread_published_at, entry.thread_id) <= (:through_time::timestamptz, :through_id::uuid)
      AND (entry.thread_published_at, entry.thread_id) > (:published_at::timestamptz, :thread_id::uuid)
    ORDER BY entry.thread_published_at ASC, entry.thread_id ASC
    LIMIT :limit::integer
  )
  UNION ALL
  (
    SELECT 0, entry.thread_id, entry.published_at
    FROM content.publication_policy_classification entry
    WHERE NOT :ascending::boolean AND :subject_id::nullable(uuid) IS NULL
      AND entry.route = :route::integer AND entry.board_id = :board_id::uuid
      AND cardinality(:choices::uuid[]) = 0
      AND (entry.published_at, entry.thread_id) <= (:through_time::timestamptz, :through_id::uuid)
      AND (entry.published_at, entry.thread_id) < (:published_at::timestamptz, :thread_id::uuid)
    ORDER BY entry.published_at DESC, entry.thread_id DESC
    LIMIT :limit::integer
  )
  UNION ALL
  (
    SELECT 0, entry.thread_id, entry.published_at
    FROM content.publication_policy_classification entry
    WHERE :ascending::boolean AND :subject_id::nullable(uuid) IS NULL
      AND entry.route = :route::integer AND entry.board_id = :board_id::uuid
      AND cardinality(:choices::uuid[]) = 0
      AND (entry.published_at, entry.thread_id) <= (:through_time::timestamptz, :through_id::uuid)
      AND (entry.published_at, entry.thread_id) > (:published_at::timestamptz, :thread_id::uuid)
    ORDER BY entry.published_at ASC, entry.thread_id ASC
    LIMIT :limit::integer
  )
), ranked AS MATERIALIZED (
  -- One Thread can supply several branches of a union. Deduplicate before reserving lookahead.
  SELECT group_id, thread_id, published_at,
         row_number() OVER (PARTITION BY group_id
           ORDER BY CASE WHEN :ascending::boolean THEN published_at END ASC, published_at DESC,
                    CASE WHEN :ascending::boolean THEN thread_id END ASC, thread_id DESC) AS ordinal
  FROM (SELECT DISTINCT group_id, thread_id, published_at FROM candidates) AS merged
), boundaries AS (
  -- A group with no keys is still an exhausted source.
  SELECT DISTINCT ON (required.group_id) required.group_id, ranked.ordinal, ranked.published_at, ranked.thread_id
  FROM (
    SELECT group_id FROM selected
    UNION
    SELECT 0 WHERE :subject_id::nullable(uuid) IS NOT NULL OR cardinality(:choices::uuid[]) = 0
  ) AS required
  LEFT JOIN ranked ON ranked.group_id = required.group_id AND ranked.ordinal <= :limit::integer
  ORDER BY required.group_id, ranked.ordinal DESC
), driver AS (
  -- Prefer the shortest exhausted group. Otherwise take the window reaching farthest in this order.
  SELECT group_id FROM boundaries
  ORDER BY ordinal ASC NULLS FIRST,
           CASE WHEN :ascending::boolean THEN published_at END DESC, published_at ASC,
           CASE WHEN :ascending::boolean THEN thread_id END DESC, thread_id ASC, group_id
  LIMIT 1
)
SELECT ranked.thread_id,
       to_char(ranked.published_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time
FROM ranked JOIN driver USING (group_id)
ORDER BY ranked.ordinal
LIMIT :limit::integer;
