SELECT j.package_id,j.route FROM content.video_job j
JOIN core.partition p ON p.partition_no=(j.route >> 4) AND p.write_state='active'
WHERE j.available_at<=:at::text::timestamptz ORDER BY j.available_at,j.package_id LIMIT 8;
