-- unbound: one scan cursor and at most one private lag row per home (4096).
SELECT extract(epoch FROM s.last_sweep_at)::float8 AS last_sweep,
       s.max_sweep_ms, l.*
FROM access.main_lifecycle_scan s
CROSS JOIN (
  SELECT count(*)::integer AS pending,
         extract(epoch FROM min(pending_since))::float8 AS oldest,
         (count(*) FILTER (WHERE stalled_since <= statement_timestamp() - interval '2 minutes'))::integer AS stalled
  FROM access.main_lifecycle_lag
) l
WHERE s.partition_no = 0 LIMIT 1;
