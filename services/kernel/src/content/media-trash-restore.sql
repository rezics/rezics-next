UPDATE content.media
SET erased = false, trashed = false, security_revision = security_revision + 1
WHERE route = :route::integer AND media_id = :id::uuid AND uploader_id = :owner_id::uuid
  AND state IN ('uploaded','available') AND erased AND trashed AND NOT taken_down AND NOT collection_pending
RETURNING container_id, state;
