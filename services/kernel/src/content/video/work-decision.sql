INSERT INTO content.video_work_decision(id,subject_id,actor_id,principal_id,operation,details,decided_at)
VALUES (:id::uuid,:subject::uuid,:actor::uuid,:principal::nullable(uuid),:operation::text,:details::jsonb,:at::text::timestamptz);
