SELECT wanted.context_id::text AS context_id, adoption.mode, adoption.selection,
  CASE WHEN adoption.mode = 'inherit' OR (adoption.mode IS NULL AND NOT wanted.default_suppressed)
    THEN ARRAY(
      SELECT acceptance.candidate_id::text
      FROM semantic.acceptance_current AS acceptance
      WHERE acceptance.route = :route::integer AND acceptance.subject_id = :subject_id::uuid
        AND acceptance.context_id = wanted.context_id AND acceptance.verdict = 'reject'
        AND acceptance.candidate_id = ANY(:global_candidates::uuid[])
    )
    ELSE ARRAY[]::text[]
  END AS rejected
FROM unnest(:contexts::uuid[], :default_suppressed::boolean[]) AS wanted(context_id, default_suppressed)
LEFT JOIN LATERAL (
  SELECT mode, selection FROM semantic.adoption
  WHERE route = :route::integer AND subject_id = :subject_id::uuid
    AND slot_id = :slot_id::uuid AND context_id = wanted.context_id
  ORDER BY head DESC LIMIT 1
) AS adoption ON true;
