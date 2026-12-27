SELECT version_id
FROM content.knowledge_memo
WHERE route=:route AND memo_id=:memo AND owner_account_id=:owner
  AND deleted_at IS NULL AND purge_started_at IS NULL;
