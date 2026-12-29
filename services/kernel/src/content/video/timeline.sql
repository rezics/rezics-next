SELECT subject_id,duration_ms,source_package_id FROM content.video_timeline WHERE id=:timeline::uuid;
