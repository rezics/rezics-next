INSERT INTO library.fic (route, account_id, id, draft, created_at, updated_at, revision)
VALUES (:route::integer, :account_id::uuid, :id::uuid, :draft::jsonb, :created_at::timestamptz,
        :at::timestamptz, :revision::integer + 1)
ON CONFLICT (route, account_id, id) DO NOTHING
RETURNING id;
