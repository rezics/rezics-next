DELETE FROM content.benchmark_report WHERE route=:route AND id=:id AND owner_id=:owner RETURNING id;
