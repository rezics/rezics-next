SELECT * FROM content.video_publication
WHERE id=:id::uuid AND subject_id=:subject::uuid FOR UPDATE;
