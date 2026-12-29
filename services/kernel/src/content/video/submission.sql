SELECT s.* FROM content.video_submission s
JOIN core.partition p ON p.partition_no=(s.route >> 4) AND p.write_state='active' AND p.moved_to IS NULL
WHERE s.id=:id::uuid AND s.route=:route::integer;
