SELECT owner_id FROM content.benchmark_version WHERE deleted_at IS NULL AND route=:route AND id=:id FOR UPDATE;
