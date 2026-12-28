-- A reference add locks two heads in the same order even for simultaneous reciprocal links.
SELECT memo_id, version_id, head_revision_id, deleted_at, pinned, tags
FROM content.knowledge_memo
WHERE route=:route AND memo_id=ANY(:ids::uuid[]) AND owner_account_id=:owner AND purge_started_at IS NULL
  AND (deleted_at IS NULL OR deleted_at > :at::text::timestamptz - :retention_ms::bigint * interval '1 millisecond')
ORDER BY memo_id FOR UPDATE;
