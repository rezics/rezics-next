SELECT revision_id,title,created_at,editor_id
FROM content.blog_revision
WHERE route=:route AND page_id=:page_id AND article_id=:article_id
  AND (created_at,revision_id)<(:before_at::text::timestamptz,:before_id::uuid)
ORDER BY created_at DESC,revision_id DESC
LIMIT :size::integer;
