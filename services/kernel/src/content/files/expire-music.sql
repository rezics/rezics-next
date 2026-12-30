DELETE FROM content.music_submission
WHERE route=:route::integer AND owner_id=:owner::uuid AND id=:id::uuid
  AND state='uploading' AND created_at<:before::text::timestamptz;
