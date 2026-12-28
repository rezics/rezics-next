DELETE FROM content.knowledge_memo m
WHERE m.route = :route::integer AND m.owner_account_id = :owner::uuid AND m.memo_id = ANY(:ids::uuid[])
  AND NOT m.legal_hold AND m.purge_started_at IS NOT NULL AND m.head_revision_id IS NULL
  AND NOT EXISTS (
    SELECT 1 FROM content.knowledge_memo_relation e
    WHERE e.route=m.route AND e.owner_account_id=m.owner_account_id AND e.source_id=m.memo_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM content.knowledge_memo_relation e
    WHERE e.route=m.route AND e.owner_account_id=m.owner_account_id AND e.target_id=m.memo_id
  )
  AND NOT EXISTS (
    SELECT 1 FROM content.knowledge_memo_revision r WHERE r.route = m.route AND r.memo_id = m.memo_id
  );
