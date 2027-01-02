WITH batch AS MATERIALIZED (
  SELECT revision_id FROM content.blog_revision
  WHERE route=:route AND page_id=:page_id AND article_id=:article_id
    AND revision_id<>:head::uuid
  ORDER BY revision_id LIMIT 8
)
DELETE FROM content.blog_revision v USING batch b
WHERE v.route=:route AND v.page_id=:page_id AND v.article_id=:article_id AND v.revision_id=b.revision_id;
