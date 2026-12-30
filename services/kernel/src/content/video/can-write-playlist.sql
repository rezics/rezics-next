SELECT j.package_id FROM content.video_job j
JOIN content.video_submission s ON s.id=j.package_id AND s.route=j.route
JOIN core.partition p ON p.partition_no=(j.route >> 4) AND p.write_state='active'
WHERE s.deleted_at IS NULL AND j.route=:route::integer AND j.package_id=:id::uuid AND j.lease_id=:lease::uuid
 AND j.phase='playlists' AND j.available_at>:at::text::timestamptz AND s.state='verifying';
