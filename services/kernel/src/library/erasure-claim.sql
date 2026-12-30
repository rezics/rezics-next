-- A lease only spreads dispatch. Every mutation rechecks its terminal authority.
WITH due AS MATERIALIZED (
  SELECT route,account_id FROM library.erasure_job
  WHERE due_at<=statement_timestamp()
  ORDER BY due_at,route,account_id LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
UPDATE library.erasure_job j SET attempt=gen_random_uuid(),due_at=clock_timestamp()+interval '30 seconds'
FROM due WHERE (j.route,j.account_id)=(due.route,due.account_id)
RETURNING j.route,j.account_id AS "accountId",j.barrier_version AS version,j.barrier_at::text AS at,
  j.applicable,j.checkpoint,j.attempt
)
SELECT * FROM claimed LIMIT 1;
