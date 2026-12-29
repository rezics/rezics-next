SELECT package_id,route FROM content.video_job
WHERE available_at<=:at::text::timestamptz ORDER BY available_at,package_id LIMIT 8;
