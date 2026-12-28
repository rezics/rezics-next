UPDATE content.knowledge_memo
SET version_id=:version, head_revision_id=:revision, deleted_at=:deleted::nullable(text)::timestamptz,
    pinned=:pinned::boolean, tags=:tags::text[], folded_text=COALESCE(:folded::nullable(text),folded_text),
    task_total=COALESCE(:task_total::nullable(integer),task_total),
    task_open=COALESCE(:task_open::nullable(integer),task_open)
WHERE route=:route AND memo_id=:memo AND version_id=:expected;
