-- A reference add locks two heads in the same order even for simultaneous reciprocal links.
SELECT memo_id, version_id, head_revision_id, deleted_at, pinned, tags
FROM content.knowledge_memo m
WHERE route=:route AND memo_id=ANY(:ids::uuid[]) AND owner_account_id=:owner AND purge_started_at IS NULL
  AND (deleted_at IS NULL OR EXISTS (
    SELECT 1 FROM core.trash_item t WHERE t.route=m.route AND t.owner_id=m.owner_account_id
      AND t.kind='knowledge_memo' AND t.resource_id=m.memo_id::text AND t.deletion_id=m.version_id
      AND t.cleared_at IS NULL AND t.restore_until>:at::text::timestamptz
  ))
ORDER BY memo_id FOR UPDATE;
