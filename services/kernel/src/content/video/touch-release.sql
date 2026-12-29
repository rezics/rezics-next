UPDATE content.video_directory
SET changes=changes+1,updated_at=:at::text::timestamptz
WHERE subject_id=:subject::uuid AND package_id=:id::uuid AND NOT suspended
RETURNING package_id;
