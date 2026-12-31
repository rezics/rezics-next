WITH ready AS MATERIALIZED (
  SELECT task, partition_no, locator
  FROM community.worker_page
  WHERE due_at <= statement_timestamp()
    AND (NOT :drain::boolean OR task IN ('effect','project','frontier'))
  ORDER BY due_at, task, partition_no, locator
  LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE community.worker_page AS w
  SET lease = gen_random_uuid(), due_at = statement_timestamp() + interval '1 minute', again = false
  FROM ready r
  WHERE (w.task, w.partition_no, w.locator) = (r.task, r.partition_no, r.locator)
  RETURNING w.task, w.partition_no, w.locator, w.lease, w.attempt, w.member_home
)
SELECT task, partition_no, locator, lease, attempt, member_home FROM claimed LIMIT 1;
