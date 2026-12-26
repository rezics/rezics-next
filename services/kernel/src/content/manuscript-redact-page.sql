WITH page AS MATERIALIZED (
  SELECT revision_id FROM content.manuscript_revision
  WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid AND document_id=:document_id::uuid
    AND availability='available'
  ORDER BY revision_id LIMIT 25
), cleared AS (
  DELETE FROM content.hosted_manuscript_pin
  WHERE route=:route AND catalogue_id=:catalogue_id AND document_id=:document_id
    AND revision_id IN (SELECT revision_id FROM page)
)
UPDATE content.manuscript_revision
SET availability='erased',title=NULL,body=NULL,body_sha256=NULL,character_count_v1=NULL,word_count_v1=NULL,
    licence=NULL,subject_ids='{}',media_ids='{}'
WHERE route=:route AND catalogue_id=:catalogue_id AND document_id=:document_id
  AND revision_id IN (SELECT revision_id FROM page);
