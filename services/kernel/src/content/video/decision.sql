INSERT INTO content.video_decision(package_id,revision,actor_id,principal_id,operation,details,decided_at)
VALUES (:id::uuid,:revision::integer,:actor::uuid,:principal::nullable(uuid),:operation::text,:details::jsonb,:at::text::timestamptz);
