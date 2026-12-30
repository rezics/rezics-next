UPDATE content.benchmark_entry SET deleted_at=:at::text::timestamptz
WHERE version_id=:version AND id=:id AND author_id=:author AND deleted_at IS NULL
RETURNING id;
