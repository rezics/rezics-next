-- Seek through raw keys. An invisible suffix cannot make a single request scan the entire discussion.
SELECT post_id, head_revision_id, availability, visibility,
       to_char(created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS created_at
FROM content.post AS p
WHERE route = :route::integer AND thread_id = :thread_id::uuid AND post_id <> :opening_id::uuid
  AND (created_at, post_id) > (:created_at::timestamptz, :post_id::uuid)
ORDER BY p.created_at, p.post_id
LIMIT :limit::integer;
