SELECT wanted.idx, wanted.rank AS adopted_rank, c.candidate_id, c.statement, c.rank, c.release,
       c.revision, c.view_order, c.relation
FROM jsonb_to_recordset(:candidates::jsonb) wanted(idx integer, ordinal integer, route integer, subject_id uuid, candidate_id uuid, rank text)
JOIN LATERAL (
  SELECT * FROM semantic.candidate
  WHERE route = wanted.route AND subject_id = wanted.subject_id AND candidate_id >= wanted.candidate_id
  ORDER BY candidate_id LIMIT 1
) c ON c.candidate_id = wanted.candidate_id
WHERE wanted.idx IS NOT NULL
ORDER BY wanted.idx, wanted.ordinal;
