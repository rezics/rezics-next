-- Seek on native timestamps. Reylo decodes them with all six fractional digits for the cursor.
SELECT favorite_id AS id, target_kind AS "targetKind", target_id AS "targetId", post_id AS "postId", audience, note,
       created_at AS "createdAt", ranked_at AS "rankedAt", updated_at AS "updatedAt"
FROM content.favorite
WHERE route=:route AND account_id=:account_id AND collection_id IS NOT DISTINCT FROM :collection_id::nullable(uuid);
