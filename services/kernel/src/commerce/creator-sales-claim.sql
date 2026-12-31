-- Claim commits before any source or receiving transaction. A crashed worker
-- leaves a due time, never a permanent lock or an acknowledged order.
WITH due AS MATERIALIZED (
  SELECT partition_no FROM commerce.creator_sales_sweep
  WHERE next_run <= statement_timestamp()
  ORDER BY next_run, partition_no LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE commerce.creator_sales_sweep s
  SET next_run = statement_timestamp() + interval '10 minutes', lease_id = gen_random_uuid()
  FROM due WHERE s.partition_no = due.partition_no
  RETURNING s.partition_no, s.lease_id, s.attempt
)
SELECT partition_no AS home, lease_id AS lease, attempt FROM claimed LIMIT 1;
