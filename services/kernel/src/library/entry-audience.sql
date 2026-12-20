UPDATE library.entry
SET audience = :audience::text, revision = revision + 1, transaction_id = :transaction_id::uuid
WHERE route = :route AND account_id = :account_id AND subject_id = :subject_id
  AND revision = :revision AND incarnation_id = :incarnation_id::uuid
RETURNING subject_id AS "subjectId";
