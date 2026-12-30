-- No object key, source URL or storage capability is ever returned.
SELECT media_type, purpose, claimed_at IS NOT NULL AS claimed
FROM content.media
WHERE route = :route::integer AND media_id = :id::uuid AND uploader_id = :owner_id::uuid
  AND state IN ('uploaded','available') AND erased AND trashed AND NOT taken_down AND NOT collection_pending
LIMIT 1;
