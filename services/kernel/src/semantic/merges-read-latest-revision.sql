SELECT s.revision, s.security_revision::text AS security_revision
FROM (
  SELECT security_revision,
         COALESCE(CASE WHEN pg_current_xact_id_if_assigned() IS NULL THEN current_revision END, (
           SELECT revision FROM semantic.revision
           WHERE route = :route::integer AND subject_id = :subject_id::uuid
           ORDER BY revision DESC LIMIT 1
         )) AS revision
  FROM semantic.subject
  WHERE route = :route::integer AND subject_id = :subject_id::uuid
  LIMIT 1
) s
WHERE s.revision IS NOT NULL LIMIT 1;
