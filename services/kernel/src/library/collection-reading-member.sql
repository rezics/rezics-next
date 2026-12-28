SELECT m.member_id AS id, m.target_family AS "targetFamily", m.target_id AS "targetId", m.destination,
       m.note, m.added_at::text AS "addedAt", r.choice AS "readingChoice"
FROM library.collection_member m
LEFT JOIN library.collection_reading_choice r
  ON r.route=:route AND r.collection_id=:collection_id AND r.member_id=:member_id AND r.account_id=:reading_account::nullable(uuid)
WHERE m.route=:route AND m.collection_id=:collection_id AND m.member_id=:member_id AND m.deletion_id IS NULL LIMIT 1;
