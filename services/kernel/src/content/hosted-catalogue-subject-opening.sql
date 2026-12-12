-- Only the immutable opening copy named by this visibility event.
SELECT subject_ids FROM content.manuscript_revision
WHERE route=:route::integer AND catalogue_id=:catalogue_id::uuid
  AND document_id=catalogue_id AND revision_id=:revision_id::uuid
LIMIT 1;
