INSERT INTO rating.vote AS v
  (route, voter_id, question_id, target_id, personal, audience, units, revision, changed_at, transaction_id)
SELECT :route::integer, :voter_id::uuid, :question_id::uuid, :target_id::uuid, true,
       'private', :units::nullable(integer), 1, :changed_at::timestamptz, :transaction_id::uuid
FROM rating.question AS q
WHERE q.personal AND q.id = :question_id::uuid AND q.owner_id = :voter_id::uuid
  AND q.personal_lifecycle_revision = :expected_lifecycle_revision::integer
  AND (:units::nullable(integer) IS NULL OR q.personal_state = 'active')
  AND (:expected_revision::nullable(integer) IS NULL OR EXISTS (
    SELECT 1 FROM rating.vote
    WHERE route = :route::integer AND voter_id = :voter_id::uuid AND personal
      AND question_id = :question_id::uuid AND target_id = :target_id::uuid
      AND revision = :expected_revision::nullable(integer)
  ))
ON CONFLICT (route, voter_id, question_id, target_id) DO UPDATE
SET units = EXCLUDED.units, revision = v.revision + 1,
    changed_at = EXCLUDED.changed_at, transaction_id = EXCLUDED.transaction_id
WHERE v.personal AND v.revision = :expected_revision::nullable(integer)
  AND (EXCLUDED.units IS NOT NULL OR v.units IS NOT NULL)
RETURNING revision;
