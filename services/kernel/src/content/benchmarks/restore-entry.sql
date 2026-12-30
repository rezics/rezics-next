UPDATE content.benchmark_entry SET deleted_at=NULL
WHERE version_id=:version::uuid AND author_id=:owner::uuid AND id=:id::uuid AND deleted_at IS NOT NULL;
