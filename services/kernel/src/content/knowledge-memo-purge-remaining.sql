SELECT memo_id FROM content.knowledge_memo
WHERE route = :route::integer AND owner_account_id = :owner::uuid
ORDER BY memo_id LIMIT 1;
