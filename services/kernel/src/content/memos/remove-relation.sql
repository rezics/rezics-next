-- The owner may remove an unavailable target without disclosing that target.
DELETE FROM content.knowledge_memo_relation
WHERE route=:route::integer AND owner_account_id=:owner::uuid AND source_id=:source::uuid
  AND relation_id=:relation::uuid;
