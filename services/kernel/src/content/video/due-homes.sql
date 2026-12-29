-- Use only behind a closed global prefix. Each home has its own time
-- seek. Successive windows cover every home within a scheduled invocation.
SELECT j.package_id,j.route
FROM core.partition p
CROSS JOIN LATERAL (
  SELECT q.package_id,q.route,q.available_at FROM content.video_job q
  WHERE (q.route >> 4)=p.partition_no AND q.available_at<=:at::text::timestamptz
  ORDER BY q.available_at,q.package_id LIMIT 8
) j
WHERE p.partition_no>=:first_home::integer AND p.partition_no<:last_home::integer
  AND p.write_state='active' AND p.moved_to IS NULL
ORDER BY j.available_at,j.package_id LIMIT 8;
