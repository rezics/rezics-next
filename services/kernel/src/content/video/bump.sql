INSERT INTO content.video_directory(subject_id,package_id,changes,suspended,updated_at)
VALUES (:subject::uuid,:id::uuid,1,:suspended::boolean,:at::text::timestamptz)
ON CONFLICT (subject_id,package_id) DO UPDATE
SET changes=video_directory.changes+1,suspended=EXCLUDED.suspended,updated_at=EXCLUDED.updated_at;
