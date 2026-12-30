-- A completed sweep releases both confirmed and unconfirmed slots.
UPDATE content.video_submission
SET subject_id=CASE WHEN state='erased' THEN NULL ELSE subject_id END,
    reserved_bytes=0,confirmed_bytes=0,verified_parts=0,confirmed_parts=0,reserved_parts=0,playlist_bytes=0
WHERE route=:route::integer AND id=:id::uuid AND state IN ('erased','cancelled');
