SELECT favorite_id AS id, ranked_at AS rank
FROM content.favorite
WHERE route = :route::integer AND account_id = :account_id::uuid
ORDER BY ranked_at DESC, favorite_id DESC LIMIT 1;
