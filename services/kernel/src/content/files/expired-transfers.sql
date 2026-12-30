SELECT jobs.route,jobs.id,jobs.kind,jobs.owner
FROM core.partition p CROSS JOIN LATERAL (
  (SELECT s.route,s.id,'music' AS kind,s.owner_id AS owner,COALESCE(s.resumed_at,s.created_at) AS created_at
   FROM content.music_submission s
   WHERE (s.route >> 4)=p.partition_no AND s.deleted_at IS NULL AND s.state='uploading'
     AND COALESCE(s.resumed_at,s.created_at)<:before::text::timestamptz
   ORDER BY COALESCE(s.resumed_at,s.created_at),s.id LIMIT 4)
  UNION ALL
  (SELECT f.route,f.snapshot_id,'save',f.account_id,COALESCE(f.resumed_at,f.created_at) AS created_at FROM access.private_file f
   WHERE (f.route >> 4)=p.partition_no AND f.state IN ('uploading','expiring') AND NOT f.trashed AND COALESCE(f.resumed_at,f.created_at)<:before::text::timestamptz
   ORDER BY COALESCE(f.resumed_at,f.created_at),f.account_id,f.snapshot_id LIMIT 4)
) jobs
WHERE p.partition_no>=:first_home::integer AND p.partition_no<:last_home::integer
  AND p.write_state='active' AND p.moved_to IS NULL
ORDER BY jobs.created_at,jobs.id LIMIT 16;
