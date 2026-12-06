-- Release or retire a provisional attempt, including a request that has not arrived yet.
WITH input AS (
  SELECT :publication_id::uuid AS publication_id, :generation::integer AS generation
), scopes AS MATERIALIZED (
  SELECT * FROM jsonb_to_recordset(:scopes::jsonb) AS scope(
    route integer, subject_id uuid, inbound boolean, property text
  )
), retired AS (
  INSERT INTO semantic.relation_receiver_coverage AS coverage (
    route, subject_id, inbound, property, publication_id, generation, pending
  )
  SELECT scope.route, scope.subject_id, scope.inbound, scope.property,
    input.publication_id, input.generation, false
  FROM scopes AS scope CROSS JOIN input
  ON CONFLICT (route, subject_id, inbound, property, publication_id)
  DO UPDATE SET generation=EXCLUDED.generation, pending=false
  WHERE (coverage.generation = EXCLUDED.generation AND coverage.pending)
     OR (coverage.generation < EXCLUDED.generation AND NOT coverage.pending)
  RETURNING coverage.route, coverage.subject_id, coverage.inbound, coverage.property
)
SELECT NOT EXISTS (
  SELECT FROM scopes AS scope CROSS JOIN input
  WHERE NOT EXISTS (
    SELECT FROM retired WHERE (retired.route, retired.subject_id, retired.inbound, retired.property) =
      (scope.route, scope.subject_id, scope.inbound, scope.property)
  ) AND NOT EXISTS (
    SELECT FROM semantic.relation_receiver_coverage AS coverage
    WHERE (coverage.route, coverage.subject_id, coverage.inbound, coverage.property) =
      (scope.route, scope.subject_id, scope.inbound, scope.property)
      AND coverage.publication_id = input.publication_id
      AND (coverage.generation > input.generation OR (coverage.generation = input.generation AND NOT coverage.pending))
  )
) AS settled
LIMIT 1;
