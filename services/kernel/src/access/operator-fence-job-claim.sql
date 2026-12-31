-- unbound: one due lease followed by the original root and one immutable page key.
WITH due AS MATERIALIZED (
  SELECT route, continuation_id FROM access.operator_fence_job
  WHERE next_attempt <= statement_timestamp()
  ORDER BY next_attempt, route, continuation_id
  LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE access.operator_fence_job j
  SET next_attempt = clock_timestamp() + interval '15 seconds', claim_id = gen_random_uuid()
  FROM due d WHERE (j.route,j.continuation_id) = (d.route,d.continuation_id)
  RETURNING j.route, j.continuation_id, j.previous_page_key, j.claim_id
)
SELECT j.route, j.continuation_id AS "continuationId", j.claim_id AS "claimId",
       c.digest, c.expires_at <= :now::timestamptz AS expired,
       j.previous_page_key AS previous, p.next_cursor AS cursor
FROM claimed j JOIN access.committed_continuation c USING (route,continuation_id)
LEFT JOIN access.operator_fence_page p
  ON p.route=j.route AND p.continuation_id=j.continuation_id AND p.page_key=j.previous_page_key
LIMIT 1;
