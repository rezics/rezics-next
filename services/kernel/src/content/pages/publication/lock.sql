SELECT a.author_id,a.kind,a.head_revision_id,a.version_id,a.removed_at,v.filing
FROM content.blog_article a
JOIN content.blog_revision v ON v.route=a.route AND v.page_id=a.page_id
  AND v.article_id=a.article_id AND v.revision_id=a.head_revision_id
WHERE a.route=:route AND a.page_id=:page_id AND a.article_id=:article_id
FOR UPDATE OF a;
