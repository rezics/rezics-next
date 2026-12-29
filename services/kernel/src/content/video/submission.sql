SELECT s.*,COALESCE(w.suspended,false) AS work_suspended,COALESCE(w.revision,0) AS work_revision
FROM content.video_submission s
LEFT JOIN content.video_work_policy w ON w.subject_id=s.subject_id
JOIN core.partition p ON p.partition_no=(s.route >> 4) AND p.write_state='active'
WHERE s.id=:id::uuid AND s.route=:route::integer;
