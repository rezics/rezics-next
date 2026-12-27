SELECT memo_id FROM content.knowledge_memo
WHERE route = :route::integer AND owner_account_id = :owner::uuid AND NOT legal_hold
ORDER BY memo_id LIMIT :size::integer FOR UPDATE;
