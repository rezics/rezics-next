-- unbound: one durable scan cursor and one home retry point, never a source checkpoint.
-- Each home has four consecutive slots. Restarting cannot renew a busy home's burst.
SELECT s.visit, ((s.visit / 4) % 4096)::integer AS partition_no,
       s.visit % 4 = 3 AS last_slot, statement_timestamp()::text AS began,
       coalesce(l.retry_at > statement_timestamp(), false) AS deferred
FROM access.main_lifecycle_scan s
LEFT JOIN access.main_lifecycle_lag l ON l.partition_no = (s.visit / 4) % 4096
WHERE s.partition_no = 0 LIMIT 1;
