-- At most 64 ordered seeks of limit keys. Only the bounded union is deduplicated and sorted.
WITH candidates AS MATERIALIZED (
    SELECT candidate.thread_id, candidate.created_at
    FROM unnest(:choices::uuid[]) AS selection(id)
    CROSS JOIN LATERAL (
      SELECT entry.thread_id, entry.created_at
      FROM content.publication_policy_choice entry
      WHERE NOT :ascending::boolean
        AND entry.route = :route::integer AND entry.board_id = :board_id::uuid
        AND entry.choice_id = selection.id
        AND (entry.created_at, entry.thread_id) < (:created_at::timestamptz, :thread_id::uuid)
      ORDER BY entry.created_at DESC, entry.thread_id DESC
      LIMIT :limit::integer
    ) candidate
    UNION ALL
    (
      SELECT entry.thread_id, entry.created_at
      FROM content.publication_policy_classification entry
      WHERE NOT :ascending::boolean
        AND entry.route = :route::integer AND entry.board_id = :board_id::uuid
        AND cardinality(:choices::uuid[]) = 0
        AND (entry.created_at, entry.thread_id) < (:created_at::timestamptz, :thread_id::uuid)
      ORDER BY entry.created_at DESC, entry.thread_id DESC
      LIMIT :limit::integer
    )
    UNION ALL
    SELECT candidate.thread_id, candidate.created_at
    FROM unnest(:choices::uuid[]) AS selection(id)
    CROSS JOIN LATERAL (
      SELECT entry.thread_id, entry.created_at
      FROM content.publication_policy_choice entry
      WHERE :ascending::boolean
        AND entry.route = :route::integer AND entry.board_id = :board_id::uuid
        AND entry.choice_id = selection.id
        AND (entry.created_at, entry.thread_id) > (:created_at::timestamptz, :thread_id::uuid)
      ORDER BY entry.created_at ASC, entry.thread_id ASC
      LIMIT :limit::integer
    ) candidate
    UNION ALL
    (
      SELECT entry.thread_id, entry.created_at
      FROM content.publication_policy_classification entry
      WHERE :ascending::boolean
        AND entry.route = :route::integer AND entry.board_id = :board_id::uuid
        AND cardinality(:choices::uuid[]) = 0
        AND (entry.created_at, entry.thread_id) > (:created_at::timestamptz, :thread_id::uuid)
      ORDER BY entry.created_at ASC, entry.thread_id ASC
      LIMIT :limit::integer
    )
), unique_keys AS (
    SELECT DISTINCT thread_id, created_at FROM candidates
)
SELECT thread_id,
       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS cursor_time
FROM unique_keys
ORDER BY CASE WHEN :ascending::boolean THEN created_at END ASC,
         CASE WHEN NOT :ascending::boolean THEN created_at END DESC,
         CASE WHEN :ascending::boolean THEN thread_id END ASC, thread_id DESC
LIMIT :limit::integer;
