SELECT candidate.candidate_id::text
FROM semantic.candidate AS candidate
JOIN semantic.subject AS subject USING (route, subject_id)
WHERE candidate.route = :route::integer AND candidate.subject_id = :subject_id::uuid
  AND candidate.slot_id = :slot_id::uuid AND candidate.candidate_id = ANY(:candidates::uuid[])
  AND candidate.relation AND NOT candidate.erasure_private AND subject.visibility = 'visible';
