UPDATE content.media
SET uploader_id=NULL,reservation_request_id=NULL,
    container_id=CASE WHEN purpose='avatar' THEN media_id ELSE container_id END
WHERE route=:route::integer AND media_id=:id::uuid AND uploader_id=:account_id::uuid
  AND ((:purged::boolean AND storage_purged AND erased AND NOT trashed)
    OR (NOT :purged::boolean AND NOT erased AND claimed_at IS NOT NULL AND NOT collection_pending
      AND (purpose<>'cover' OR wiki_credit_erased)))
RETURNING media_id;
