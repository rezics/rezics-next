WITH input AS (
  SELECT :publication_id::uuid AS publication_id, :generation::integer AS generation
), scopes AS MATERIALIZED (
  SELECT DISTINCT scope.route, scope.subject_id, scope.inbound, scope.property
  FROM jsonb_to_recordset(:scopes::jsonb) AS scope(
    route integer, subject_id uuid, inbound boolean, property text
  )
), admission AS MATERIALIZED (
  SELECT NOT EXISTS (
    SELECT FROM scopes CROSS JOIN input
    WHERE (
      SELECT redirect.target FROM semantic.redirect AS redirect
      WHERE redirect.route=scopes.route AND redirect.subject_id=scopes.subject_id
      ORDER BY redirect.sequence DESC LIMIT 1
    ) IS NOT NULL OR EXISTS (
      SELECT FROM semantic.identity_epoch_group AS identity
      LEFT JOIN semantic.identity_epoch_prearm_bridge AS bridge
        ON bridge.partition_no=identity.partition_no AND bridge.generation=identity.generation
      WHERE identity.partition_no=scopes.route/16 AND identity.terminal=scopes.subject_id
        AND (identity.pending_job IS NOT NULL OR bridge.job_id IS NOT NULL)
    ) OR EXISTS (
      SELECT FROM semantic.relation_receiver_coverage AS coverage
      WHERE (coverage.route, coverage.subject_id, coverage.inbound, coverage.property) =
            (scopes.route, scopes.subject_id, scopes.inbound, scopes.property)
        AND coverage.publication_id=input.publication_id
        AND (coverage.generation > input.generation OR
          (coverage.generation = input.generation AND NOT coverage.pending))
    )
  ) AS admitted
), armed AS (
  INSERT INTO semantic.relation_receiver_coverage AS coverage (
    route, subject_id, inbound, property, publication_id, generation, pending
  )
  SELECT scopes.route, scopes.subject_id, scopes.inbound, scopes.property, input.publication_id, input.generation, true
  FROM input CROSS JOIN scopes CROSS JOIN admission
  WHERE admission.admitted
  ON CONFLICT (route, subject_id, inbound, property, publication_id)
  DO UPDATE SET generation=EXCLUDED.generation, pending=true
  WHERE coverage.generation < EXCLUDED.generation
)
SELECT admitted FROM admission LIMIT 1;
