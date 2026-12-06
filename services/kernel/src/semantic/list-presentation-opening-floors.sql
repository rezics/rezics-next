-- Keep the active pointer even when none of the requested originals has a public floor.
SELECT active.digest, active.head, floors.id, floors.revision
FROM core.partition home
LEFT JOIN LATERAL (
  SELECT digest, head FROM semantic.definition_activation
  WHERE route = 0 ORDER BY head DESC LIMIT 1
) active ON true
LEFT JOIN LATERAL (
  SELECT s.subject_id::text AS id, s.security_revision::text AS revision
  FROM unnest(:routes::integer[], :ids::uuid[]) AS wanted(route, id)
  CROSS JOIN LATERAL (
    SELECT subject_id, security_revision FROM semantic.subject
    WHERE (route, subject_id) = (wanted.route, wanted.id) AND visibility = 'visible' LIMIT 1
  ) s
) floors ON active.digest IS NOT NULL
WHERE home.partition_no = 0 AND home.write_state = 'active';
