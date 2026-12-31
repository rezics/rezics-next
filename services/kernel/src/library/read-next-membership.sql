-- One live original in collection_member_identity_original suffices, even with many rereads.
SELECT subject_id AS "subjectId"
FROM library.collection_member
WHERE route = :route AND subject_id = :subject_id AND collection_id = :collection_id
  AND deletion_id IS NULL
LIMIT 1;
