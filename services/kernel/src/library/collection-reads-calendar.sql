SELECT member_id AS id, target_family AS "targetFamily", target_id AS "targetId", destination, note,
       ordinal_key AS "ordinalKey", added_at::text AS "addedAt", substr(note, 12, 10) AS "readingDay"
FROM library.collection_member
WHERE route = :route AND collection_id = :collection_id AND deletion_id IS NULL
  AND note ~ '^[[]readalong [0-9]{4}-[0-9]{2}-[0-9]{2}'
  AND (substr(note, 12, 10) COLLATE "C", ordinal_key, member_id) >
      (:after_day::text, :after_ordinal_key::text, :after_member_id::uuid)
ORDER BY substr(note, 12, 10) COLLATE "C", ordinal_key, member_id
LIMIT :limit;
