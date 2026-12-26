-- Only the retiring generation named in the sealed cleanup claim.
WITH page AS MATERIALIZED (
  SELECT ctid AS row_id FROM content.hosted_manuscript_pin
  WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid AND selection_id=:generation_id::uuid
  ORDER BY document_id,revision_id LIMIT :row_limit::integer
), removed AS (
  DELETE FROM content.hosted_manuscript_pin p
  WHERE p.route=:route AND p.catalogue_id=:catalogue_id AND p.selection_id=:generation_id
    AND p.ctid=ANY(ARRAY(SELECT row_id FROM page))
  RETURNING 1
), discarded AS (
  DELETE FROM content.hosted_manuscript_candidate
  WHERE route=:route AND catalogue_id=:catalogue_id AND generation_id=:generation_id
    AND (SELECT count(*) FROM removed)<:row_limit
  RETURNING 1
)
SELECT ((SELECT count(*) FROM removed)+(SELECT count(*) FROM discarded))::integer AS deleted;
