SELECT e.id,e.version_id,v.route FROM content.benchmark_entry e
JOIN content.benchmark_version v ON v.id=e.version_id
JOIN core.partition p ON p.partition_no=(v.route >> 4) AND p.write_state='active'
WHERE v.deleted_at IS NULL AND e.deleted_at IS NULL AND (e.state='pending' OR (e.state='running' AND e.started_at<now()-interval '5 minutes'))
ORDER BY e.created_at,e.id LIMIT 8;
