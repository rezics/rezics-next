SELECT id,payload FROM content.benchmark_entry
WHERE version_id=:version AND id=ANY(:entries::uuid[]) AND state='ready';
