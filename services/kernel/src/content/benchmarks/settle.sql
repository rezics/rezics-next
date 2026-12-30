UPDATE content.benchmark_entry e SET state=:state::text, payload=:payload::jsonb, summary=:summary::jsonb
FROM content.benchmark_version v
WHERE v.deleted_at IS NULL AND e.deleted_at IS NULL AND e.version_id=v.id AND v.route=:route AND e.version_id=:version AND e.id=:id AND e.state='running';
