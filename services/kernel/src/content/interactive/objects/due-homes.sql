-- When a moved home occupies the oldest prefix, keep making progress in
-- rotating windows over active homes. Both lateral seeks are index bounded.
SELECT d.kind,d.route,d.id,d.owner
FROM core.partition p CROSS JOIN LATERAL (
  (SELECT 'package'::text AS kind,route,package_version_id AS id,owner_id AS owner,expires_at AS due
   FROM content.interactive_package
   WHERE (route >> 4)=p.partition_no AND expires_at<=statement_timestamp()
   ORDER BY expires_at,package_version_id LIMIT 4)
  UNION ALL
  (SELECT 'object'::text AS kind,route,object_id AS id,owner_id AS owner,due
   FROM content.interactive_object
   WHERE (route >> 4)=p.partition_no AND due<=statement_timestamp()
   ORDER BY due,object_id LIMIT 8)
) d
WHERE p.partition_no>=:first_home::integer AND p.partition_no<:last_home::integer
  AND p.write_state='active' AND p.moved_to IS NULL
ORDER BY d.due,d.id LIMIT 64;
