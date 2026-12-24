SELECT favorite_id AS id, target_kind AS "targetKind", target_id AS "targetId", post_id AS "postId",
       created_at AS "savedAt", audience, collection_id AS "collectionId"
FROM content.favorite
WHERE route = :route AND account_id = :account_id
  AND NOT EXISTS (SELECT 1 FROM content.erasure_fence
                  WHERE route = :route AND account_id = :account_id AND closed_at IS NOT NULL);
