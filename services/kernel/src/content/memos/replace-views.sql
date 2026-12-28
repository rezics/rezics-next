UPDATE content.knowledge_memo_views
SET version_id = :version::uuid, views = :views::jsonb
WHERE route = :route::integer AND owner_account_id = :owner::uuid AND version_id = :expected::uuid;
