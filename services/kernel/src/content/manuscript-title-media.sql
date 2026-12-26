-- An editor can carry the exact original's existing claims. No new claims or transfers.
SELECT m.media_id
FROM content.media m
WHERE m.route=:route::integer AND m.media_id=ANY(:ids::uuid[]) AND m.container_id=:catalogue_id::uuid
  AND m.uploader_id=:author_id::uuid AND m.purpose='manuscript-image' AND m.state='available'
  AND m.claimed_document_id=:catalogue_id::uuid AND m.claimed_at IS NOT NULL
  AND NOT m.erased AND NOT m.collection_pending AND NOT m.taken_down
ORDER BY m.media_id FOR SHARE OF m;
