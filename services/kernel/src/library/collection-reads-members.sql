WITH input AS (
  SELECT :after_ordinal_key::nullable(text) AS after_ordinal_key,
         :after_member_id::nullable(uuid) AS after_member_id
)
SELECT (SELECT choice FROM library.collection_reading_choice c
        WHERE c.route=m.route AND c.account_id=:reading_account::nullable(uuid)
          AND c.collection_id=m.collection_id AND c.member_id=m.member_id) AS "readingChoice",
       member_id AS id, target_family AS "targetFamily", target_id AS "targetId", destination, subject_id AS "subjectId", note, ordinal_key AS "ordinalKey", added_at::text AS "addedAt"
FROM library.collection_member m
  CROSS JOIN input
WHERE route = :route AND collection_id = :collection_id
  AND deletion_id IS NULL
  AND (input.after_ordinal_key IS NULL OR (ordinal_key, member_id) > (input.after_ordinal_key, input.after_member_id))
ORDER BY ordinal_key, member_id
LIMIT :limit;
