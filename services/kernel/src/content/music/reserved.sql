SELECT id FROM content.music_submission
WHERE deleted_at IS NULL AND owner_id=:owner::uuid AND state IN ('uploading','pending','published')
ORDER BY id LIMIT 128;
