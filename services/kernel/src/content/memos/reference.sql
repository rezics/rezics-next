-- Absence is observable only while both of the owner's memos are active.
SELECT s.version_id AS "sourceVersionId", t.version_id AS "targetVersionId", r.relation_id AS "relationId"
FROM content.knowledge_memo s
JOIN content.knowledge_memo t
  ON t.route=s.route AND t.owner_account_id=s.owner_account_id AND t.memo_id=:target::uuid
LEFT JOIN content.knowledge_memo_relation r
  ON r.route=s.route AND r.owner_account_id=s.owner_account_id AND r.source_id=s.memo_id AND r.target_id=t.memo_id
WHERE s.route=:route::integer AND s.owner_account_id=:owner::uuid AND s.memo_id=:source::uuid
  AND s.deleted_at IS NULL AND s.purge_started_at IS NULL
  AND t.deleted_at IS NULL AND t.purge_started_at IS NULL
LIMIT 1;
