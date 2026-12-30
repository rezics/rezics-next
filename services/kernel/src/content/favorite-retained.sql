SELECT note, target_family AS "targetFamily", target_id AS "targetId"
FROM content.favorite
WHERE route = :route::integer AND account_id = :account_id::uuid AND favorite_id = :favorite_id::uuid
  AND deleted_at IS NOT NULL
LIMIT 1;
