INSERT INTO library.fic (route, account_id, id, draft, created_at, updated_at)
VALUES (:route, :account_id, :id, :draft::jsonb, :at::timestamptz, :at::timestamptz)
RETURNING id, revision;
