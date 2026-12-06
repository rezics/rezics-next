-- Release or retire a provisional attempt, including a request that has not arrived yet.
INSERT INTO semantic.relation_receiver_coverage AS coverage (
  route, subject_id, inbound, property, publication_id, generation, pending
)
SELECT scope.route, scope.subject_id, scope.inbound, scope.property,
  :publication_id::uuid, :generation::integer, false
FROM jsonb_to_recordset(:scopes::jsonb) AS scope(
  route integer, subject_id uuid, inbound boolean, property text
)
ON CONFLICT (route, subject_id, inbound, property, publication_id)
DO UPDATE SET generation=EXCLUDED.generation, pending=false
WHERE (coverage.generation = EXCLUDED.generation AND coverage.pending)
   OR (coverage.generation < EXCLUDED.generation AND NOT coverage.pending);
