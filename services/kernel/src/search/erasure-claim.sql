-- A short lease spreads delivery. The source receipt and command still authorize each advance.
WITH due AS MATERIALIZED (
  SELECT partition_no,account_id FROM search.erasure_progress
  WHERE due_at IS NOT NULL AND due_at<=statement_timestamp() AND NOT acked
  ORDER BY due_at,partition_no,account_id LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE search.erasure_progress p SET due_at=clock_timestamp()+interval '15 seconds',attempt=gen_random_uuid()
  FROM due WHERE (p.partition_no,p.account_id)=(due.partition_no,due.account_id)
  RETURNING p.partition_no AS home,p.account_id,p.version,p.at::text,p.attempt,
    p.personal_requested AND NOT p.personal_complete AS personal,p.copies_requested AS copies
)
SELECT * FROM claimed LIMIT 1;
