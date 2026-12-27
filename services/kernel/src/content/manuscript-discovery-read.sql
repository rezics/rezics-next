-- Only a published opening can supply the label or the reference set.
SELECT r.revision_id, d.decision_id, d.title_key IS NOT NULL AS enabled,
       cardinality(r.subject_ids)=0 AS independent,
       CASE WHEN NOT EXISTS (
         SELECT FROM content.manuscript_revision_restriction h
         WHERE h.route=r.route AND h.revision_id=r.revision_id AND h.lifted_at IS NULL
       ) THEN content.manuscript_title_value(r.route,r.catalogue_id,r.revision_id,r.title,r.title_editor_id) END AS title
FROM content.manuscript m
JOIN content.manuscript_revision r USING (route,catalogue_id,document_id)
LEFT JOIN content.manuscript_discovery d ON d.route=m.route AND d.catalogue_id=m.catalogue_id
  AND d.revision_id=m.published_revision_id
WHERE m.route=:route::integer AND m.catalogue_id=:catalogue_id::uuid AND m.document_id=m.catalogue_id
  AND m.visibility='published' AND m.availability='available' AND NOT m.author_erased
  AND r.revision_id=m.published_revision_id AND r.availability='available'
LIMIT 1;
