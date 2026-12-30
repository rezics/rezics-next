WITH candidates AS MATERIALIZED (
 (SELECT id,route,true AS version FROM content.drive_version WHERE due<=:at::text::timestamptz ORDER BY due,id LIMIT 32)
 UNION ALL
 (SELECT id,route,false AS version FROM content.drive_node WHERE trashed_at<=:at::text::timestamptz-interval '30 days' ORDER BY trashed_at,id LIMIT 32)
)
SELECT c.id,c.route,c.version FROM candidates c
JOIN core.partition p ON p.partition_no=(c.route >> 4) WHERE p.write_state='active' AND p.moved_to IS NULL;
