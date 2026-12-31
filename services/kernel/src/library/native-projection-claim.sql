-- Seek one due partition, then its first unfinished event. An earlier failed
-- job delays its own partition without walking that partition's queued suffix.
WITH due AS MATERIALIZED (
  SELECT partition_no,consumer FROM library.native_projection_lane
  WHERE consumer=:consumer::text AND due_at<=statement_timestamp()
  ORDER BY due_at,partition_no LIMIT 1 FOR UPDATE SKIP LOCKED
), leased AS (
  UPDATE library.native_projection_lane l SET attempt=gen_random_uuid(),due_at=clock_timestamp()+interval '30 seconds'
  FROM due WHERE (l.partition_no,l.consumer)=(due.partition_no,due.consumer)
  RETURNING l.partition_no,l.consumer,l.attempt
)
SELECT l.partition_no,l.attempt,j.position,j.event_seq,j.epoch
FROM leased l CROSS JOIN LATERAL (
  SELECT position,event_seq,epoch FROM library.native_projection
  WHERE partition_no=l.partition_no AND consumer=l.consumer ORDER BY position,event_seq LIMIT 1
) j LIMIT 1;
