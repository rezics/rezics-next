SELECT s.* FROM content.video_submission s
JOIN core.partition p ON p.partition_no=(s.route >> 4) AND p.write_state='active'
WHERE s.id=:id::uuid AND s.route=:route::integer;
