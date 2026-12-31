-- Only a completed account erasure or Gallery retirement sweep releases physical storage.
UPDATE content.video_submission
SET subject_id=NULL,reserved_bytes=0,confirmed_bytes=0,verified_parts=0,
    confirmed_parts=0,reserved_parts=0,playlist_bytes=0
WHERE route=:route::integer AND id=:id::uuid AND state='erased' AND owner_id IS NULL;
