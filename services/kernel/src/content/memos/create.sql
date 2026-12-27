INSERT INTO content.knowledge_memo
    (route, memo_id, owner_account_id, version_id, head_revision_id, created_at)
VALUES (:route::integer, :memo::uuid, :owner::uuid, :version::uuid, :revision::uuid, :at::text::timestamptz);
