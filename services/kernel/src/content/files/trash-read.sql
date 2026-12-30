SELECT n.name AS title,NULL::text AS detail
FROM content.drive_node n
WHERE :kind::text='drive_node' AND n.id=:id::uuid AND n.withdrawn_by=:owner::uuid
  AND n.deletion_id=:episode::uuid
UNION ALL
SELECT v.name AS title,v.sha256 AS detail
FROM content.drive_version v
WHERE :kind='drive_version' AND v.id=:id AND v.owner_id=:owner
  AND v.state='withdrawn' AND v.deletion_id=:episode
LIMIT 1;
