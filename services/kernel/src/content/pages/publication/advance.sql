UPDATE content.blog_article
SET version_id=:version_id::uuid,head_revision_id=:head::uuid,
    updated_at=:at::text::timestamptz,removed_at=:removed_at::nullable(text)::timestamptz
WHERE route=:route AND page_id=:page_id AND article_id=:article_id AND version_id=:expected::uuid;
