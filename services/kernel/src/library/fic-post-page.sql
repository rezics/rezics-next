SELECT item.id, item.revision, item.draft, item.created_at::text, item.updated_at::text
FROM (
  SELECT id FROM library.fic_post
  WHERE route=:route AND account_id=:account_id AND post_id=:post_id AND id<:after_id
  ORDER BY id DESC LIMIT :limit
) wanted
CROSS JOIN LATERAL (
  SELECT id, revision, draft, created_at, updated_at
  FROM library.fic
  WHERE route=:route AND account_id=:account_id AND id=wanted.id
  LIMIT 1
) item
ORDER BY item.id DESC;
