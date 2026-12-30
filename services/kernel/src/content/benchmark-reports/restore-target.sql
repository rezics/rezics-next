SELECT subject_id,evidence FROM content.benchmark_report
WHERE route=:route::integer AND id=:id::uuid AND owner_id=:owner::uuid AND deleted_at IS NOT NULL;
