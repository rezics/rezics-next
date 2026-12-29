-- A package can have one appeal and at most two reviews. Only the most
-- recent review and the sole appeal have text mirrored on the submission.
SELECT selected.id AS package_id, latest.operation,latest.actor_id,latest.principal_id
FROM unnest(:ids::uuid[]) AS selected(id)
CROSS JOIN (VALUES ('review'),('appeal')) expected(operation)
CROSS JOIN LATERAL (
  SELECT d.operation,d.actor_id,d.principal_id
  FROM content.video_decision d
  WHERE d.package_id=selected.id AND d.operation=expected.operation
  ORDER BY d.revision DESC LIMIT 1
) latest;
