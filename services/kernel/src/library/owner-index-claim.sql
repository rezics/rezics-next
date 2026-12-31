-- A lost worker leaves the same native frontier eligible after its lease.
WITH due AS MATERIALIZED (
  SELECT route,account_id FROM library.fact_source_head
  WHERE owner_index_due_at<=statement_timestamp()
  ORDER BY owner_index_due_at,route,account_id LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE library.fact_source_head h
  SET owner_index_attempt=gen_random_uuid(),owner_index_due_at=clock_timestamp()+interval '30 seconds'
  FROM due WHERE (h.route,h.account_id)=(due.route,due.account_id)
  RETURNING h.route,h.account_id,h.owner_index_attempt AS attempt,h.owner_index_failures AS failures
)
SELECT * FROM claimed LIMIT 1;
