SELECT thread_id, board_id,
       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at,
       source_epoch, source_position
FROM content.publication_policy_thread
WHERE route = :route::integer AND board_id = :board_id::uuid
  AND (created_at, thread_id) < (:created_at::timestamptz, :thread_id::uuid)
ORDER BY publication_policy_thread.created_at DESC, thread_id DESC
LIMIT :limit::integer;
