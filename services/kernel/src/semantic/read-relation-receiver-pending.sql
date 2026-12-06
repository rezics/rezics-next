-- Retain the ordered seek even when one anchor owns most of the pending rows.
SELECT scope.subject_id::text AS subject, scope.property
FROM jsonb_to_recordset(:scopes::jsonb) AS scope(
  route integer, subject_id uuid, inbound boolean, property text
)
CROSS JOIN LATERAL (
  SELECT coverage.property
  FROM semantic.relation_receiver_coverage AS coverage
  WHERE coverage.pending AND coverage.route=scope.route
    AND coverage.subject_id=scope.subject_id AND coverage.inbound=scope.inbound
    AND coverage.property >= COALESCE(scope.property, '')
  ORDER BY coverage.property
  LIMIT 1
) AS following
WHERE scope.property IS NULL OR following.property=scope.property;
