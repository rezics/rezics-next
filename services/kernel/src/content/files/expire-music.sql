-- Recheck after discovery. Opening the recovery window and suspending the
-- upload must commit together, while claimed chunks stay under custody.
WITH window_start AS (
  SELECT :before::text::timestamptz AS cutoff
), expired AS (
  UPDATE content.music_submission s SET deleted_at=w.cutoff+interval '168 hours'
  FROM window_start w WHERE s.route=:route::integer AND s.owner_id=:owner::uuid AND s.id=:id::uuid
    AND s.deleted_at IS NULL AND s.state='uploading' AND COALESCE(s.resumed_at,s.created_at)<w.cutoff
  RETURNING s.route,s.owner_id,s.id,s.deleted_at
)
SELECT core.register_trash(route,owner_id,'music_submission',id::text,NULL,deleted_at,NULL)
FROM expired;
