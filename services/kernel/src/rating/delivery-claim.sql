-- An interrupted page becomes due without a scan of in-flight work.
WITH due AS MATERIALIZED (
  SELECT partition_no,consumer FROM rating.delivery_lane
  WHERE next_run<=statement_timestamp()
  ORDER BY next_run,partition_no,consumer LIMIT 1 FOR UPDATE SKIP LOCKED
), claimed AS (
  UPDATE rating.delivery_lane l SET lease=gen_random_uuid(),next_run=clock_timestamp()+interval '60 seconds'
  FROM due d WHERE (l.partition_no,l.consumer)=(d.partition_no,d.consumer)
  RETURNING l.partition_no,l.consumer,l.lease
)
SELECT partition_no,consumer,lease::text AS lease FROM claimed LIMIT 1;
