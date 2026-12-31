-- Only the fresh slot in this transaction can attest that no event payload
-- left Search through the generic dispatcher. Historical receipts stay independent.
WITH closed AS (
  UPDATE core.history_event_consumer h SET state='completed',coordinate_only=true
  FROM core.outbox o
  WHERE h.partition_no=:home::integer AND h.position=:position::bigint AND h.event_seq=:sequence::integer
    AND h.consumer=:consumer::text AND h.workflow_id=:workflow::text AND h.state='open'
    AND h.xmin=pg_current_xact_id()::xid
    AND (o.partition_no,o.position,o.event_seq)=(h.partition_no,h.position,h.event_seq)
    AND o.id=:event::uuid AND o.epoch=:epoch::integer AND o.type=:type::text AND o.payload_state='present'
    AND o.data=:data::jsonb
    AND (NOT :locator::boolean OR EXISTS(
      SELECT FROM access.erasure_locator_work l
      WHERE l.workflow_id=h.workflow_id AND l.effect=h.consumer AND l.state='open'
        AND l.xmin=pg_current_xact_id()::xid
    ))
  RETURNING true AS settled
)
SELECT settled FROM closed LIMIT 1;
