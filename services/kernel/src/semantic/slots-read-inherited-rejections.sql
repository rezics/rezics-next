-- Only expanded inherited candidates can have a current local rejection.
SELECT wanted.candidate_id::text AS candidate_id
FROM unnest(:candidate_ids::uuid[]) AS wanted(candidate_id)
JOIN LATERAL (
  SELECT a.verdict
  FROM semantic.acceptance_current a
  WHERE a.route = :route::integer AND a.subject_id = :subject_id::uuid
    AND a.context_id = :context_id::uuid AND a.candidate_id = wanted.candidate_id
  LIMIT 1
) current_choice ON current_choice.verdict = 'reject'
WHERE wanted.candidate_id IS NOT NULL;
