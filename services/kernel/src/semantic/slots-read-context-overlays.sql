WITH scope AS (SELECT :route::integer AS route, :subject_id::uuid AS subject_id)
SELECT wanted.context_id::text AS context_id, adoption.mode, adoption.selection,
  CASE WHEN adoption.mode = 'inherit' OR (adoption.mode IS NULL AND NOT wanted.default_suppressed)
    THEN ARRAY(
      SELECT acceptance.candidate_id::text
      FROM semantic.acceptance_current AS acceptance
      WHERE acceptance.route = scope.route AND acceptance.subject_id = scope.subject_id
        AND acceptance.context_id = wanted.context_id AND acceptance.verdict = 'reject'
        AND acceptance.candidate_id = ANY(:global_candidates::uuid[])
    )
    ELSE ARRAY[]::text[]
  END AS rejected
FROM scope
CROSS JOIN unnest(:contexts::uuid[], :default_suppressed::boolean[]) AS wanted(context_id, default_suppressed)
LEFT JOIN LATERAL (
  SELECT mode, selection FROM semantic.adoption
  WHERE semantic.adoption.route = scope.route AND semantic.adoption.subject_id = scope.subject_id
    AND slot_id = :slot_id::uuid AND context_id = wanted.context_id
  ORDER BY head DESC LIMIT 1
) AS adoption ON true;
