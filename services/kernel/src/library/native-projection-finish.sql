-- The same attempt, source and open consumer must all still exist. A missing
-- match leaves both the pending coordinate and the original receipt untouched.
WITH owned AS MATERIALIZED (
  SELECT j.partition_no,j.consumer,j.position,j.event_seq
  FROM library.native_projection j
  JOIN library.native_projection_lane l USING (partition_no,consumer)
  JOIN core.outbox o USING (partition_no,position,event_seq,epoch)
  WHERE j.partition_no=:partition_no::integer AND j.consumer=:consumer::text
    AND j.position=:position::bigint AND j.event_seq=:event_seq::integer AND j.epoch=:epoch::integer
    AND l.attempt=:attempt::uuid AND l.due_at>clock_timestamp()
    AND o.payload_state='present' AND o.id=:event_id::uuid
    AND o.type=:type::text AND o.recorded_at=:time::text::timestamptz
    AND o.subject IS NOT DISTINCT FROM :subject::nullable(text) AND o.data=:data::jsonb
  FOR UPDATE OF l,j FOR SHARE OF o
), closed AS (
  UPDATE core.history_event_consumer r SET state='completed',coordinate_only=true
  FROM owned j
  WHERE (r.partition_no,r.consumer,r.position,r.event_seq)=(j.partition_no,j.consumer,j.position,j.event_seq)
    AND r.workflow_id=:workflow_id::text AND r.state='open' AND NOT r.coordinate_only
  RETURNING r.partition_no,r.consumer,r.position,r.event_seq
), removed AS (
  DELETE FROM library.native_projection j USING closed c
  WHERE (j.partition_no,j.consumer,j.position,j.event_seq)=(c.partition_no,c.consumer,c.position,c.event_seq)
  RETURNING j.partition_no,j.consumer
), settled AS (
  UPDATE library.native_projection_lane l
  SET pending=l.pending-1,attempt=NULL,failures=0,
      due_at=CASE WHEN l.pending>1 THEN clock_timestamp() END
  FROM removed r WHERE (l.partition_no,l.consumer)=(r.partition_no,r.consumer)
  RETURNING l.consumer
)
SELECT consumer FROM settled LIMIT 1;
