SELECT id,payload FROM content.benchmark_entry
WHERE deleted_at IS NULL AND version_id=:version AND id=ANY(:entries::uuid[]) AND state='ready';
