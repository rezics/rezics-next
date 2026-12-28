WITH page AS MATERIALIZED (
  SELECT route,memo_id,version_id,head_revision_id,created_at,original_captured_at,deleted_at,pinned,tags,task_total,task_open
  FROM content.knowledge_memo
  WHERE route=:route AND owner_account_id=:owner AND deleted_at IS NOT NULL AND purge_started_at IS NULL
    AND deleted_at > :cutoff::text::timestamptz
    AND (deleted_at,memo_id)<(:before_at::text::timestamptz,:before_id::uuid)
  ORDER BY deleted_at DESC,memo_id DESC
  LIMIT :size::integer
)
SELECT m.memo_id,m.version_id,m.created_at,m.original_captured_at,m.deleted_at,m.pinned,m.tags,m.task_total,m.task_open,
       r.revision_id,r.created_at AS saved_at,r.excerpt,
       to_char(m.deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time_key
FROM page m JOIN content.knowledge_memo_revision r
  ON r.route=m.route AND r.memo_id=m.memo_id AND r.revision_id=m.head_revision_id
ORDER BY m.deleted_at DESC,m.memo_id DESC;
