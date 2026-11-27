-- Keep the latest bounded rejected set per display slot, before excluding its selected candidates.
SELECT wanted.idx, recent.candidate_id, recent.statement, recent.rank, recent.release,
       recent.revision, recent.view_order, recent.relation
FROM jsonb_to_recordset(:slots::jsonb) AS wanted(idx integer, route integer, subject_id uuid, slot_id uuid, cap integer, excluded uuid[])
JOIN LATERAL (
  SELECT c.*, a.revision AS decision_revision
  FROM semantic.acceptance_current AS a
  JOIN LATERAL (
    SELECT candidate.* FROM semantic.candidate AS candidate
    WHERE candidate.route = wanted.route AND candidate.subject_id = wanted.subject_id
      AND candidate.candidate_id >= a.candidate_id
    ORDER BY candidate.candidate_id LIMIT 1
  ) AS c ON c.candidate_id = a.candidate_id
  WHERE a.route = wanted.route AND a.subject_id = wanted.subject_id AND a.context_id = :context_id::uuid
    AND a.slot_id = wanted.slot_id AND a.verdict = 'reject'
  ORDER BY a.revision DESC, a.candidate_id
  LIMIT wanted.cap
) AS recent ON NOT (recent.candidate_id = ANY(wanted.excluded))
WHERE wanted.idx IS NOT NULL
ORDER BY wanted.idx, recent.revision, recent.view_order, recent.candidate_id;
