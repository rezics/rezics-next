SELECT version_id, head_revision_id, deleted_at, pinned, tags
FROM content.knowledge_memo
WHERE route=:route AND memo_id=:memo AND owner_account_id=:owner AND purge_started_at IS NULL
  AND (deleted_at IS NULL OR deleted_at > :at::text::timestamptz - :retention_ms::bigint * interval '1 millisecond')
FOR UPDATE;
