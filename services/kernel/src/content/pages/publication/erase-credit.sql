WITH batch AS MATERIALIZED (
  SELECT revision_id FROM content.blog_revision
  WHERE editor_id=:account::uuid AND route=:route AND page_id=:page_id AND article_id=:article_id
  ORDER BY revision_id LIMIT 8
), edits AS (
  UPDATE content.blog_revision v SET editor_id=NULL,byline=NULL
  FROM batch b
  WHERE v.route=:route AND v.page_id=:page_id AND v.article_id=:article_id AND v.revision_id=b.revision_id
  RETURNING v.revision_id
)
UPDATE content.blog_article
SET author_id=CASE WHEN author_id=:account::uuid THEN NULL ELSE author_id END,version_id=:version_id::uuid
WHERE route=:route AND page_id=:page_id AND article_id=:article_id
  AND (author_id=:account::uuid OR EXISTS (SELECT FROM edits));
