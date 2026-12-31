WITH due AS MATERIALIZED (
  SELECT source_id FROM search.trending_withdrawal
  WHERE due_at<=statement_timestamp() ORDER BY due_at,source_id LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE search.trending_withdrawal w SET due_at=clock_timestamp()+interval '15 seconds',attempt=gen_random_uuid()
  FROM due WHERE w.source_id=due.source_id RETURNING w.source_id,w.attempt
)
SELECT * FROM claimed LIMIT 1;
