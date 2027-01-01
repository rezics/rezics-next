UPDATE content.page
SET classification = :classification::jsonb,
    version_id = :version_id::uuid,
    updated_at = :at::text::timestamptz
WHERE route = :route::integer AND page_id = :page_id::uuid
  AND version_id = :expected::uuid AND deleted_at IS NULL;
