SELECT id, revision, draft, created_at::text, updated_at::text
FROM library.fic
WHERE route=:route AND account_id=:account_id AND id=:id
LIMIT 1;
