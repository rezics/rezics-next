-- The attempt is a disposable lease. The source generation, lock and frontier remain authoritative.
WITH due AS MATERIALIZED (
  SELECT route, account_id, collection_id FROM library.canonical_source_job
  WHERE due_at <= statement_timestamp()
  ORDER BY due_at, route, account_id, collection_id LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE library.canonical_source_job job
  SET pending = false, attempt = gen_random_uuid(), due_at = clock_timestamp() + interval '90 seconds'
  FROM due
  WHERE (job.route, job.account_id, job.collection_id) = (due.route, due.account_id, due.collection_id)
  RETURNING job.route, job.account_id, job.collection_id, job.attempt, job.failures
)
SELECT * FROM claimed LIMIT 1;
