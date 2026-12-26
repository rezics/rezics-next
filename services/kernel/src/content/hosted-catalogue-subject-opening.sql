-- The public sides of a visibility decision, never the working copy on withdrawal.
SELECT revision_id, subject_ids FROM content.manuscript_revision
WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid
  AND document_id=catalogue_id AND revision_id=ANY(:revision_ids::uuid[])
LIMIT 2;
