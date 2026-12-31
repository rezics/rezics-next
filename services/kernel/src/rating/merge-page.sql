-- The checkpoint names the first unprocessed pair. Reserve one of 100 reads
-- for the indexed successor seek after all voter homes have committed.
SELECT voter_id AS "voterId", question_id AS "questionId"
FROM rating.population_vote
WHERE route = :route::integer AND population_id = :population_id::uuid AND target_id = :target_id::uuid
  AND (voter_id, question_id) >= (
    COALESCE(:voter_id::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid),
    COALESCE(:question_id::nullable(uuid), '00000000-0000-0000-0000-000000000000'::uuid)
  )
ORDER BY voter_id, question_id LIMIT :page_size::integer;
