SELECT subject_id::text AS id, route, type AS kind
FROM semantic.subject
WHERE route = :route::integer AND subject_id = :id::uuid
UNION
SELECT source_id::text, route, kind
FROM search.discovery_copy
WHERE route = :route::integer AND source_id = :id::uuid
  AND prefix = :prefix::text AND generation = :generation::bigint AND kind <> 'account';
