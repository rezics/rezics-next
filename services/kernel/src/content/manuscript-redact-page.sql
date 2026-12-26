-- The number of generations pinning one revision is unbounded. Drain a
-- separate page by document and invalidate only those private summaries.
WITH pins AS MATERIALIZED (
  SELECT ctid AS row_id FROM content.hosted_manuscript_pin
  WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid AND document_id=:document_id::uuid
  ORDER BY revision_id,selection_id LIMIT 25
), cleared AS (
  DELETE FROM content.hosted_manuscript_pin p
  WHERE p.route=:route AND p.catalogue_id=:catalogue_id AND p.document_id=:document_id
    AND p.ctid=ANY(ARRAY(SELECT row_id FROM pins))
  RETURNING p.selection_id
), invalidated AS (
  DELETE FROM content.hosted_manuscript_candidate
  WHERE route=:route AND catalogue_id=:catalogue_id AND generation_id IN (SELECT selection_id FROM cleared)
), page AS MATERIALIZED (
  SELECT revision_id FROM content.manuscript_revision
  WHERE route=:route AND catalogue_id=:catalogue_id AND document_id=:document_id AND availability='available'
  ORDER BY revision_id LIMIT 25
), redacted AS (
  UPDATE content.manuscript_revision
  SET availability='erased',title=NULL,body=NULL,body_sha256=NULL,character_count_v1=NULL,word_count_v1=NULL,
      licence=NULL,subject_ids='{}',media_ids='{}'
  WHERE route=:route AND catalogue_id=:catalogue_id AND document_id=:document_id
    AND revision_id IN (SELECT revision_id FROM page)
  RETURNING 1
)
SELECT (SELECT count(*) FROM cleared)::integer AS pins, (SELECT count(*) FROM redacted)::integer AS revisions;
