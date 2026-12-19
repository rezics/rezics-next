SELECT count(*)::integer AS used FROM content.benchmark_entry WHERE version_id=:id;
