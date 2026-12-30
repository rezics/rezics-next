-- Clearing removes the address but retains the revision. No fence means the initial revision.
SELECT fence.revision::text AS revision,
       saved.revision::text AS saved_revision,
       catalogue_id,
       publication_revision_id,
       occurrence_id,
       body_language,
       target_post_id,
       target_document_id,
       target_revision_id,
       encode(target_sha256, 'hex') AS target_sha256,
       document_block_id,
       document_offset
FROM library.hosted_reading_fence AS fence
LEFT JOIN library.hosted_reading AS saved
  ON saved.route = fence.route AND saved.account_id = fence.account_id AND saved.subject_id = fence.subject_id
WHERE fence.route = :route::integer
  AND fence.account_id = :account_id::uuid
  AND fence.subject_id = :subject_id::uuid
LIMIT 1;
