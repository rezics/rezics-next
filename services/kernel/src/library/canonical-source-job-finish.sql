-- Recheck pending under the row lock. A concurrent wake is either retained here or recreates the job.
WITH owned AS MATERIALIZED (
  SELECT route, account_id, collection_id, pending
  FROM library.canonical_source_job
  WHERE (route,account_id,collection_id,attempt)=(:route::int,:account_id::uuid,:collection_id::uuid,:attempt::uuid)
  FOR UPDATE
), resumed AS (
  UPDATE library.canonical_source_job j
  SET pending = true, attempt = NULL,
      due_at = clock_timestamp() + :delay_seconds::int * interval '1 second',
      failures = :failures::int
  FROM owned o
  WHERE (j.route,j.account_id,j.collection_id)=(o.route,o.account_id,o.collection_id)
    AND (o.pending OR :failures::int > 0)
)
DELETE FROM library.canonical_source_job j USING owned o
WHERE (j.route,j.account_id,j.collection_id)=(o.route,o.account_id,o.collection_id)
  AND NOT o.pending AND :failures::int = 0;
