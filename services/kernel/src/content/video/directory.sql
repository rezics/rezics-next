SELECT r.id,COALESCE(d.changes,0) AS changes,COALESCE(d.suspended,false) AS suspended,d.updated_at,
 COALESCE(w.suspended,false) AS work_suspended,COALESCE(w.revision,0) AS work_revision
FROM jsonb_to_recordset(:targets::jsonb) AS r(subject_id uuid,id uuid,home integer)
JOIN core.partition p ON p.partition_no=r.home AND p.write_state='active' AND p.moved_to IS NULL
LEFT JOIN content.video_work_policy w ON w.subject_id=r.subject_id
LEFT JOIN content.video_directory d ON d.subject_id=r.subject_id AND d.package_id=r.id;
