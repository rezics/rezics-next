SELECT s.visibility, s.security_revision::text AS security, latest.revision, s.type,
       COALESCE(p.link_date_version, 0)::text AS version
FROM semantic.subject s
JOIN LATERAL (
  SELECT revision FROM semantic.revision
  WHERE route=s.route AND subject_id=s.subject_id ORDER BY revision DESC LIMIT 1
) latest ON true
LEFT JOIN semantic.subject_page_publication p USING (route,subject_id)
WHERE s.route=:route::integer AND s.subject_id=:subject_id::uuid LIMIT 1;
