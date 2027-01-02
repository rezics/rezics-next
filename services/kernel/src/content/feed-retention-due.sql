-- Keep the normal empty or light sweep to two ordered index probes per election.
WITH input AS MATERIALIZED (
  SELECT statement_timestamp() - :retention_ms::bigint * interval '1 millisecond' AS cutoff
), due AS (
  (SELECT occurred_at, partition_no FROM content.feed_activity
   WHERE occurred_at <= (SELECT cutoff FROM input) ORDER BY occurred_at, partition_no LIMIT 1)
  UNION ALL
  (SELECT occurred_at, partition_no FROM content.feed_inbox
   WHERE occurred_at <= (SELECT cutoff FROM input) ORDER BY occurred_at, partition_no LIMIT 1)
)
-- A missing owner still has an expired head. Route it to the window sweep,
-- which can advance other homes without claiming this one is drained.
SELECT d.partition_no, coalesce(p.write_state = 'active' AND p.moved_to IS NULL, false) AS writable
FROM due d LEFT JOIN core.partition p ON p.partition_no = d.partition_no
ORDER BY d.occurred_at, d.partition_no LIMIT 1;
