SELECT revision_id,starts_at,published_at,ends_at,visibility,choices
FROM content.blog_release
WHERE route=:route AND page_id=:page_id AND article_id=:article_id;
