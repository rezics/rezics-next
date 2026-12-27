SELECT s.visibility, s.security_revision::text AS security, s.revision, s.type,
       COALESCE(p.link_date_version, 0)::text AS version
FROM (
  SELECT visibility, security_revision, type,
         COALESCE(CASE WHEN pg_current_xact_id_if_assigned() IS NULL THEN current_revision END, (
           SELECT revision FROM semantic.revision
           WHERE route=:route::integer AND subject_id=:subject_id::uuid ORDER BY revision DESC LIMIT 1
         )) AS revision
  FROM semantic.subject
  WHERE route=:route::integer AND subject_id=:subject_id::uuid
  LIMIT 1
) s
LEFT JOIN semantic.subject_page_publication p ON p.route=:route::integer AND p.subject_id=:subject_id::uuid
WHERE s.revision IS NOT NULL LIMIT 1;
