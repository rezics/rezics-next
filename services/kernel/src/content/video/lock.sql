SELECT s.*,COALESCE(w.suspended,false) AS work_suspended,COALESCE(w.revision,0) AS work_revision
FROM content.video_submission s LEFT JOIN content.video_work_policy w ON w.subject_id=s.subject_id
WHERE s.id=:id::uuid AND s.route=:route::integer FOR UPDATE OF s;
