SELECT id FROM content.video_submission
WHERE deleted_at IS NULL AND owner_id=:owner::uuid AND state IN ('draft','uploading','verifying')
ORDER BY id LIMIT 8;
