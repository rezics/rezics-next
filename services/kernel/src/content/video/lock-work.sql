SELECT suspended AS work_suspended,revision AS work_revision
FROM content.video_work_policy WHERE subject_id=:subject::uuid FOR UPDATE;
