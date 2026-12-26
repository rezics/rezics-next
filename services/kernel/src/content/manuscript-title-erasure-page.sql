-- Read only the editor's copies. A fresh prefix seek resumes after every
-- committed batch, including after a lost response.
WITH opening AS MATERIALIZED (
  SELECT m.route, m.catalogue_id FROM content.manuscript m
  WHERE m.route = :route::integer AND m.catalogue_id = :catalogue_id::uuid
    AND m.document_id = m.catalogue_id
  FOR UPDATE OF m
), page AS MATERIALIZED (
  SELECT r.route, r.catalogue_id, r.revision_id
  FROM content.manuscript_revision r
  WHERE r.route = :route::integer AND r.catalogue_id = :catalogue_id::uuid
    AND r.title_editor_id = :editor_id::uuid AND EXISTS (SELECT 1 FROM opening)
  ORDER BY r.revision_id LIMIT 25
), changed AS (
  UPDATE content.manuscript_revision r
  SET title = CASE WHEN content.retain_manuscript_title(r.route, r.catalogue_id, r.revision_id)
                   THEN r.title ELSE '' END,
      title_editor_id = NULL
  FROM page p
  WHERE r.route = p.route AND r.catalogue_id = p.catalogue_id
    AND r.document_id = p.catalogue_id AND r.revision_id = p.revision_id
    AND r.title_editor_id = :editor_id::uuid
  RETURNING r.revision_id
), bumped AS (
  UPDATE content.manuscript m SET security_revision = security_revision + 1
  WHERE m.route = :route::integer AND m.catalogue_id = :catalogue_id::uuid
    AND m.document_id = m.catalogue_id AND EXISTS (SELECT FROM changed)
  RETURNING m.head_revision_id
)
SELECT (SELECT count(*)::integer FROM page) AS selected,
       (SELECT count(*)::integer FROM changed) AS cleared,
       (SELECT head_revision_id FROM bumped) AS head_revision_id
FROM opening;
