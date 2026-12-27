SELECT id, label, meaning, personal_state AS state, personal_lifecycle_revision AS "lifecycleRevision"
FROM rating.question
WHERE personal AND owner_id = :owner_id::uuid AND id = :question_id::uuid
LIMIT 1;
