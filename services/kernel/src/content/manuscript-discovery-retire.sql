-- A departing title contributor only retires a decision when the actual
-- published label was cleared. An unrelated private edit has no effect.
WITH changed AS (
DELETE FROM content.manuscript_discovery d
WHERE d.route=:route::integer AND d.catalogue_id=:catalogue_id::uuid
  AND (NOT :missing_title_only::boolean OR EXISTS (
    SELECT FROM content.manuscript_revision r
    WHERE r.route=d.route AND r.catalogue_id=d.catalogue_id AND r.document_id=d.catalogue_id
      AND r.revision_id=d.revision_id AND r.title=''
  ))
RETURNING decision_id, title_key IS NOT NULL AS enabled
)
SELECT * FROM changed LIMIT 1;
