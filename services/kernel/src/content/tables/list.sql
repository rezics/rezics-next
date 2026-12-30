SELECT table_id, version_id, name, row_count, created_at, saved_at,
       to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time_key
FROM content.knowledge_table
WHERE deleted_at IS NULL AND route = :route AND owner_account_id = :owner
  AND (created_at, table_id) < (:before_at::text::timestamptz, :before_id::uuid)
ORDER BY created_at DESC, table_id DESC
LIMIT :size::integer;
