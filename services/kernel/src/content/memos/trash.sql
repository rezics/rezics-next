WITH page AS MATERIALIZED (
  SELECT m.route,m.memo_id,m.version_id,m.head_revision_id,m.created_at,m.original_captured_at,m.deleted_at,
         m.pinned,m.tags,m.task_total,m.task_open,t.restore_until
  FROM content.knowledge_memo m
  JOIN core.trash_item t ON t.route=m.route AND t.owner_id=m.owner_account_id
    AND t.kind='knowledge_memo' AND t.resource_id=m.memo_id::text AND t.deletion_id=m.version_id
  WHERE m.route=:route AND m.owner_account_id=:owner AND m.deleted_at IS NOT NULL AND m.purge_started_at IS NULL
    AND t.cleared_at IS NULL AND t.restore_until>:at::text::timestamptz
    AND (m.deleted_at,m.memo_id)<(:before_at::text::timestamptz,:before_id::uuid)
  ORDER BY m.deleted_at DESC,m.memo_id DESC
  LIMIT :size::integer
)
SELECT m.memo_id,m.version_id,m.restore_until,m.created_at,m.original_captured_at,m.deleted_at,m.pinned,m.tags,m.task_total,m.task_open,
       r.revision_id,r.created_at AS saved_at,r.excerpt,
       to_char(m.deleted_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time_key
FROM page m JOIN content.knowledge_memo_revision r
  ON r.route=m.route AND r.memo_id=m.memo_id AND r.revision_id=m.head_revision_id
ORDER BY m.deleted_at DESC,m.memo_id DESC;
