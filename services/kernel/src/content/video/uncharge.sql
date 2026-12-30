WITH released AS (
  UPDATE content.video_submission SET subject_id=CASE WHEN state='erased' THEN NULL ELSE subject_id END, reserved_bytes=0,confirmed_bytes=0,verified_parts=0,confirmed_parts=0,reserved_parts=0
  WHERE route=:route::integer AND id=:id::uuid AND state='erased' AND owner_id IS NULL
  RETURNING owner_id
)
UPDATE content.video_quota q SET reserved_bytes=q.reserved_bytes-:bytes::text::bigint
FROM released WHERE q.owner_id=released.owner_id;
