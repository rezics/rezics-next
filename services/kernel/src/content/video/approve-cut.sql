INSERT INTO content.video_timeline(id,subject_id,duration_ms,source_package_id)
VALUES (:timeline::uuid,:subject::uuid,:duration::integer,:id::uuid)
ON CONFLICT (subject_id,id) DO NOTHING;
