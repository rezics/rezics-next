UPDATE content.benchmark_version SET deleted_at=:at::text::timestamptz
WHERE route=:route AND id=:id AND owner_id=:owner AND deleted_at IS NULL
RETURNING id;
