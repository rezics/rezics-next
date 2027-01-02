UPDATE content.page
SET settings=COALESCE(:settings::nullable(jsonb),settings),
    theme=COALESCE(:theme::nullable(jsonb),theme),
    deleted_at=CASE WHEN :deleted::boolean THEN :at::text::timestamptz ELSE NULL END,
    updated_at=:at::text::timestamptz, version_id=:version::uuid
WHERE route=:route::integer AND page_id=:page::uuid AND version_id=:expected::uuid
  AND (deleted_at IS NOT NULL)=:restore::boolean;
