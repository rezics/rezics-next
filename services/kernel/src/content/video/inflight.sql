SELECT id FROM content.video_submission
WHERE owner_id=:owner::uuid AND state IN ('draft','uploading','verifying')
ORDER BY id LIMIT 8;
