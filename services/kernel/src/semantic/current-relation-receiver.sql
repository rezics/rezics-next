SELECT coverage.subject_id::text AS subject
FROM jsonb_to_recordset(:scopes::jsonb) AS scope(
  route integer, subject_id uuid, inbound boolean, property text
)
JOIN semantic.relation_receiver_coverage AS coverage
  ON (coverage.route, coverage.subject_id, coverage.inbound, coverage.property) =
     (scope.route, scope.subject_id, scope.inbound, scope.property)
WHERE coverage.publication_id=:publication_id::uuid
  AND coverage.generation=:generation::integer AND coverage.pending
ORDER BY coverage.route, coverage.subject_id, coverage.inbound, coverage.property
FOR SHARE OF coverage;
