INSERT INTO content.video_work_policy(subject_id) VALUES (:subject::uuid)
ON CONFLICT (subject_id) DO NOTHING;
