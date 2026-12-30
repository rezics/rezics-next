SELECT d.id,d.route
FROM core.partition p
CROSS JOIN LATERAL (
  SELECT id,route,due FROM content.file_object
  WHERE (route >> 4)=p.partition_no AND due<=statement_timestamp()
  ORDER BY due,id LIMIT 8
) d
WHERE p.partition_no>=:first_home::integer AND p.partition_no<:last_home::integer
  AND p.write_state='active' AND p.moved_to IS NULL
ORDER BY d.due,d.id LIMIT 64;
