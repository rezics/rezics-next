INSERT INTO content.knowledge_memo_views (route, owner_account_id, version_id, views)
VALUES (:route::integer, :owner::uuid, :version::uuid, :views::jsonb)
ON CONFLICT (route, owner_account_id) DO NOTHING;
