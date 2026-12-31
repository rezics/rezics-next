UPDATE library.collection_member
SET note = CASE WHEN :set_destination::boolean THEN note ELSE :note::nullable(text) END,
    destination = CASE WHEN :set_destination::boolean THEN :destination::nullable(jsonb) ELSE destination END,
    transaction_id = :transaction_id
WHERE route = :route AND collection_id = :collection_id AND member_id = :member_id AND deletion_id IS NULL
RETURNING collection_id AS "collectionId", member_id AS id, target_family AS "targetFamily", target_id AS "targetId", subject_id AS "subjectId", note, ordinal_key AS "ordinalKey",
          added_at::text AS "addedAt";
