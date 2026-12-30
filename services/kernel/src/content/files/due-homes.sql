SELECT c.id,c.route
FROM core.partition p CROSS JOIN LATERAL (
  SELECT id,route,due FROM content.drive_version
  WHERE (route >> 4)=p.partition_no AND state IN ('staged','removing') AND due<=:at::text::timestamptz
  ORDER BY due,id LIMIT 4
) c
WHERE p.partition_no>=:first_home::integer AND p.partition_no<:last_home::integer
 AND p.write_state='active' AND p.moved_to IS NULL
ORDER BY c.due,c.id LIMIT 32;
