SELECT c.id,c.route,c.version
FROM core.partition p CROSS JOIN LATERAL (
  (SELECT id,route,true AS version,due FROM content.drive_version
   WHERE (route >> 4)=p.partition_no AND due<=:at::text::timestamptz ORDER BY due,id LIMIT 4)
  UNION ALL
  (SELECT id,route,false AS version,trashed_at+interval '30 days' AS due FROM content.drive_node
   WHERE (route >> 4)=p.partition_no AND trashed_at<=:at::text::timestamptz-interval '30 days'
   ORDER BY trashed_at,id LIMIT 4)
) c
WHERE p.partition_no>=:first_home::integer AND p.partition_no<:last_home::integer
 AND p.write_state='active' AND p.moved_to IS NULL
ORDER BY c.due,c.id LIMIT 32;
