SELECT revision_id,created_at AS saved_at,excerpt,
       to_char(created_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time_key
FROM content.knowledge_memo_revision
WHERE route=:route AND memo_id=:memo
  AND (created_at,revision_id)<(:before_at::text::timestamptz,:before_id::uuid)
ORDER BY created_at DESC,revision_id DESC
LIMIT :size::integer;
