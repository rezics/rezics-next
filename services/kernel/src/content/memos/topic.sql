-- Resolve only the explicitly selected slot of the active saved head. Never fetch the body.
SELECT r.subject_ids[(:slot::integer + 1)] AS original
FROM content.knowledge_memo m
JOIN content.knowledge_memo_revision r
  ON r.route=m.route AND r.memo_id=m.memo_id AND r.revision_id=m.head_revision_id
WHERE m.route=:route::integer AND m.owner_account_id=:owner::uuid AND m.memo_id=:memo::uuid
  AND m.version_id=:version::uuid AND m.deleted_at IS NULL AND m.purge_started_at IS NULL;
