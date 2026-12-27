UPDATE content.knowledge_memo
SET version_id=:version, head_revision_id=:revision, deleted_at=:deleted::nullable(text)::timestamptz
WHERE route=:route AND memo_id=:memo AND version_id=:expected;
