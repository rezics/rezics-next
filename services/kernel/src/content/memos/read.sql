SELECT m.version_id, m.created_at, m.original_captured_at, m.pinned, m.tags, r.revision_id, r.created_at AS saved_at,
       r.canonical_bytes, r.body_sha256, r.excerpt, r.subject_ids
FROM content.knowledge_memo m
JOIN content.knowledge_memo_revision r
  ON r.route=m.route AND r.memo_id=m.memo_id AND r.revision_id=COALESCE(:revision::nullable(uuid),m.head_revision_id)
WHERE m.route=:route AND m.memo_id=:memo AND m.owner_account_id=:owner
  AND m.deleted_at IS NULL AND m.purge_started_at IS NULL;
