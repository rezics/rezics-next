-- Seek the next eight records before checking topology. A disabled
-- partition may own an arbitrarily long prefix of the time index.
WITH due AS MATERIALIZED (
  SELECT j.package_id,j.route,j.available_at FROM content.video_job j
  WHERE j.available_at<=:at::text::timestamptz
  ORDER BY j.available_at,j.package_id LIMIT 8
)
SELECT due.package_id,due.route,(p.write_state='active' AND p.moved_to IS NULL) AS active
FROM due LEFT JOIN core.partition p ON p.partition_no=(due.route >> 4)
ORDER BY due.available_at,due.package_id;
