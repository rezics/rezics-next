UPDATE content.knowledge_memo
SET version_id=:version, head_revision_id=:revision, deleted_at=:deleted::nullable(text)::timestamptz,
    pinned=:pinned::boolean, tags=:tags::text[], folded_text=COALESCE(:folded::nullable(text),folded_text)
WHERE route=:route AND memo_id=:memo AND version_id=:expected;
