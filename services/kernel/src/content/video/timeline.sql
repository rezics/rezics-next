SELECT duration_ms FROM content.video_timeline
WHERE subject_id=:subject::uuid AND id=:timeline::uuid;
