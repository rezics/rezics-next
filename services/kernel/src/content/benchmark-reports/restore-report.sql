UPDATE content.benchmark_report SET deleted_at=NULL
WHERE route=:route::integer AND owner_id=:owner::uuid AND id=:id::uuid AND deleted_at IS NOT NULL;
