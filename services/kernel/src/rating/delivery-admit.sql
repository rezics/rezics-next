-- The relay can transfer only a receipt created in its current transaction.
-- A replay must find the original work or remain open, never mint new proof.
WITH inserted AS (
  INSERT INTO rating.delivery(partition_no,position,event_seq,consumer,epoch,event_id)
  SELECT h.partition_no,h.position,h.event_seq,h.consumer,o.epoch,o.id
  FROM core.history_event_consumer h JOIN core.outbox o USING(partition_no,position,event_seq)
  JOIN core.partition p USING(partition_no)
  WHERE p.write_state='active' AND p.moved_to IS NULL AND p.epoch=o.epoch AND p.position>=o.position
    AND h.partition_no=:partition_no::integer AND h.position=:source_position::text::bigint
    AND h.event_seq=:event_seq::integer AND h.consumer=:consumer::text
    AND h.workflow_id=:workflow_id::text AND h.state='open' AND NOT h.coordinate_only
    AND h.xmin::text::bigint=pg_current_xact_id()::text::bigint % 4294967296
    AND o.payload_state='present' AND o.epoch=:epoch::integer AND o.id=:event_id::uuid
    AND o.type=:event_type::text AND o.subject IS NOT DISTINCT FROM :subject::nullable(text)
    AND o.recorded_at=:event_time::text::timestamptz AND o.data=:payload::jsonb
  RETURNING partition_no,consumer
), wake AS (
  -- Serialize even a no-op wake against the final page's empty-lane decision.
  INSERT INTO rating.delivery_lane AS lane(partition_no,consumer)
  SELECT partition_no,consumer FROM inserted
  ON CONFLICT(partition_no,consumer) DO UPDATE SET next_run=clock_timestamp()
  WHERE lane.next_run IS NULL
)
SELECT EXISTS(SELECT FROM inserted) AS admitted LIMIT 1;
