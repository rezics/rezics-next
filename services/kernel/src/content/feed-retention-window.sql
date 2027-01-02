-- Probe at most one due entry per index per writable home. A fenced home's
-- backlog cannot consume any of its neighbours' turns, even with equal timestamps.
WITH homes AS MATERIALIZED (
  SELECT partition_no FROM core.partition
  WHERE partition_no >= :first_home::integer AND partition_no < :end_home::integer
    AND write_state = 'active' AND moved_to IS NULL
  ORDER BY partition_no
), input AS MATERIALIZED (
  SELECT statement_timestamp() - :retention_ms::bigint * interval '1 millisecond' AS cutoff
)
SELECT h.partition_no
FROM homes h CROSS JOIN LATERAL (
  (SELECT 1 FROM content.feed_activity
   WHERE partition_no = h.partition_no AND occurred_at <= (SELECT cutoff FROM input)
   ORDER BY occurred_at LIMIT 1)
  UNION ALL
  (SELECT 1 FROM content.feed_inbox
   WHERE partition_no = h.partition_no AND occurred_at <= (SELECT cutoff FROM input)
   ORDER BY occurred_at LIMIT 1)
  LIMIT 1
) due
ORDER BY h.partition_no;
