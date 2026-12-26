-- An editor can reach terminal state before the Content cleanup bumps the
-- opening version. Recheck the bounded set of selected private titles too.
SELECT r.revision_id, content.manuscript_title_value(r.route,r.catalogue_id,r.revision_id,r.title,r.title_editor_id) AS title
FROM content.manuscript_revision r
WHERE r.route=:route::integer AND r.catalogue_id=:catalogue_id::uuid AND r.document_id=r.catalogue_id
  AND r.revision_id=ANY(:ids::uuid[]) AND r.availability='available';
