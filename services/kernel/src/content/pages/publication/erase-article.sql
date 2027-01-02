WITH removed_head AS (
  DELETE FROM content.blog_revision
  WHERE route=:route AND page_id=:page_id AND article_id=:article_id AND revision_id=:head
  RETURNING revision_id
)
DELETE FROM content.blog_article a USING removed_head h
WHERE a.route=:route AND a.page_id=:page_id AND a.article_id=:article_id AND a.head_revision_id=h.revision_id;
