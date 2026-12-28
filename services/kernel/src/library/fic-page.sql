SELECT id, revision, draft, created_at::text, updated_at::text
FROM library.fic
WHERE route=:route AND account_id=:account_id AND id<:after_id
ORDER BY id DESC LIMIT :limit;
