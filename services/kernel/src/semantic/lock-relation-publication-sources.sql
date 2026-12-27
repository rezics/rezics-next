-- The minimizer takes a conflicting lock before clearing the original candidate.
SELECT candidate.candidate_id::text
FROM semantic.candidate AS candidate
JOIN core.partition AS home ON home.partition_no = candidate.route / 16
WHERE candidate.route = :route::integer AND candidate.subject_id = :subject_id::uuid
  AND candidate.slot_id = :slot_id::uuid AND candidate.candidate_id = ANY(:candidates::uuid[])
  AND candidate.relation AND NOT candidate.erasure_private AND home.write_state = 'active'
  AND NOT EXISTS (
    SELECT FROM semantic.record_lifecycle AS lifecycle
    WHERE (lifecycle.route, lifecycle.subject_id, lifecycle.candidate_id) =
      (candidate.route, candidate.subject_id, candidate.candidate_id)
      AND lifecycle.state <> 'active'
      AND (lifecycle.state <> 'deleted' OR candidate.candidate_id IS DISTINCT FROM :absence::nullable(uuid))
  )
  AND (candidate.candidate_id IS NOT DISTINCT FROM :absence::nullable(uuid) OR NOT EXISTS (
    SELECT FROM semantic.retraction r
    WHERE (r.route, r.subject_id, r.candidate_id) = (candidate.route, candidate.subject_id, candidate.candidate_id)
  ))
ORDER BY candidate.candidate_id
FOR SHARE OF candidate NOWAIT;
