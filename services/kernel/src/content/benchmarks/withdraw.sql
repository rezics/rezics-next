DELETE FROM content.benchmark_version WHERE route=:route AND id=:id AND owner_id=:owner RETURNING id;
