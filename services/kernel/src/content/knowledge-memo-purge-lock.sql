SELECT memo_id FROM content.knowledge_memo
WHERE route = :route::integer AND memo_id = :memo_id::uuid AND owner_account_id = :owner::uuid
  AND version_id = :version_id::uuid AND NOT legal_hold
  AND deleted_at <= :cutoff::text::timestamptz
FOR UPDATE;
