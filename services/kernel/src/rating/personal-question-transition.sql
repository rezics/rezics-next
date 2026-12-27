UPDATE rating.question
SET personal_state = :state::text, personal_lifecycle_revision = personal_lifecycle_revision + 1
WHERE personal AND owner_id = :owner_id::uuid AND id = :question_id::uuid
  AND personal_state <> :state::text AND personal_lifecycle_revision = :expected_lifecycle_revision::integer
RETURNING personal_lifecycle_revision AS revision;
