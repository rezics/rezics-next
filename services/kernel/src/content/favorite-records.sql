SELECT favorite_id AS id, target_family AS "targetFamily", target_id AS "targetId",
       created_at AS "savedAt", audience
FROM content.favorite
WHERE deleted_at IS NULL AND route = :route AND account_id = :account_id
  AND NOT EXISTS (SELECT 1 FROM content.erasure_fence
                  WHERE route = :route AND account_id = :account_id AND closed_at IS NOT NULL);
