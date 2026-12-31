-- A renewal reopens the original too. Release this connection before running
-- the projection, whose commands can belong to another partition.
WITH original AS MATERIALIZED (
  SELECT j.partition_no,j.consumer,o.id,o.type,o.subject,o.data,
    to_char(o.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time
  FROM library.native_projection j
  JOIN core.history_event_consumer r USING (partition_no,position,event_seq,consumer)
  JOIN core.outbox o USING (partition_no,position,event_seq,epoch)
  WHERE j.partition_no=:partition_no::integer AND j.consumer=:consumer::text
    AND j.position=:position::bigint AND j.event_seq=:event_seq::integer AND j.epoch=:epoch::integer
    AND r.workflow_id=:workflow_id::text AND r.state='open' AND NOT r.coordinate_only
    AND o.payload_state='present'
  FOR SHARE OF j,r,o
), renewed AS (
  UPDATE library.native_projection_lane l SET due_at=clock_timestamp()+interval '15 minutes'
  FROM original o WHERE (l.partition_no,l.consumer)=(o.partition_no,o.consumer)
    AND l.attempt=:attempt::uuid AND l.due_at>clock_timestamp()
  RETURNING l.partition_no
)
SELECT o.id,o.type,o.subject,o.data,o.time FROM original o JOIN renewed USING (partition_no) LIMIT 1;
