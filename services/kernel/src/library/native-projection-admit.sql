-- Events supplies only newly inserted slots. Also check the receipt in this
-- transaction and match the exact committed outbox row before taking custody.
WITH queued AS (
  INSERT INTO library.native_projection (partition_no,consumer,position,event_seq,epoch)
  SELECT r.partition_no,r.consumer,r.position,r.event_seq,o.epoch
  FROM core.history_event_consumer r JOIN core.outbox o USING (partition_no,position,event_seq)
  WHERE r.partition_no=:partition_no::integer AND r.position=:position::bigint AND r.event_seq=:event_seq::integer
    AND r.consumer=:consumer::text AND r.workflow_id=:workflow_id::text AND r.state='open' AND NOT r.coordinate_only
    AND r.xmin=pg_current_xact_id_if_assigned()::xid
    AND o.epoch=:epoch::integer AND o.event_count=:event_count::integer AND o.payload_state='present'
    AND o.id=:event_id::uuid AND o.type=:type::text AND o.recorded_at=:time::text::timestamptz
    AND o.subject IS NOT DISTINCT FROM :subject::nullable(text) AND o.data=:data::jsonb
  RETURNING partition_no,consumer
), scheduled AS (
  INSERT INTO library.native_projection_lane AS l (partition_no,consumer)
  SELECT partition_no,consumer FROM queued
  ON CONFLICT (partition_no,consumer) DO UPDATE
    SET pending=l.pending+1,due_at=coalesce(l.due_at,statement_timestamp())
  RETURNING consumer
)
SELECT consumer FROM scheduled LIMIT 1;
