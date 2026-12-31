WITH jobs AS MATERIALIZED (
  (SELECT 'package'::text AS kind,route,package_version_id AS id,owner_id AS owner,expires_at AS due
   FROM content.interactive_package WHERE expires_at<=statement_timestamp()
   ORDER BY expires_at,package_version_id LIMIT 16)
  UNION ALL
  (SELECT 'object'::text AS kind,route,object_id AS id,owner_id AS owner,due
   FROM content.interactive_object WHERE due<=statement_timestamp()
   ORDER BY due,object_id LIMIT 64)
)
SELECT j.kind,j.route,j.id,j.owner,(p.write_state='active' AND p.moved_to IS NULL) AS active
FROM jobs j LEFT JOIN core.partition p ON p.partition_no=(j.route >> 4)
ORDER BY j.due,j.id;
