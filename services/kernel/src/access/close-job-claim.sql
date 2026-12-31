-- unbound: claim one due lease on the global index, then one exact native receipt.
WITH due AS MATERIALIZED (
  SELECT route, receipt_id FROM access.organization_close_job
  WHERE next_attempt <= statement_timestamp()
  ORDER BY next_attempt, route, receipt_id
  LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE access.organization_close_job j
  SET next_attempt = clock_timestamp() + interval '15 seconds'
  FROM due d WHERE (j.route,j.receipt_id) = (d.route,d.receipt_id)
  RETURNING j.route, j.receipt_id
)
SELECT w.organization_id AS "organizationId", w.step
FROM claimed j JOIN access.organization_close w USING (route,receipt_id)
WHERE NOT w.complete
LIMIT 1;
