-- Seek on native timestamps. Reylo decodes them with all six fractional digits for the cursor.
SELECT favorite_id AS id, target_family AS "targetFamily", target_id AS "targetId", audience, note,
       created_at AS "createdAt", ranked_at AS "rankedAt", updated_at AS "updatedAt"
FROM content.favorite
WHERE deleted_at IS NULL AND route=:route AND account_id=:account_id;
