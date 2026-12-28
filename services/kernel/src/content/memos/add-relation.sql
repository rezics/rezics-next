-- Both active heads are locked and version-checked in the command transaction.
INSERT INTO content.knowledge_memo_relation
    (route, owner_account_id, relation_id, source_id, target_id, created_at)
VALUES (:route::integer, :owner::uuid, :relation::uuid, :source::uuid, :target::uuid, :at::text::timestamptz)
ON CONFLICT (route, owner_account_id, source_id, target_id) DO NOTHING;
