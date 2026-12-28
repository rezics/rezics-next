SELECT version_id, views
FROM content.knowledge_memo_views
WHERE route = :route::integer AND owner_account_id = :owner::uuid;
