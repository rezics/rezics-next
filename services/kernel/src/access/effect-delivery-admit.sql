-- The deferred native relay supplies a freshly inserted receipt in this
-- transaction. Do not enroll a generic open receipt discovered by a sweep.
WITH offered AS (
    INSERT INTO access.effect_delivery(partition_no, position, event_seq, consumer)
    SELECT c.partition_no, c.position, c.event_seq, c.consumer
    FROM core.history_event_consumer c
    JOIN core.outbox o USING (partition_no, position, event_seq)
    WHERE c.partition_no=:partition_no::integer AND c.position=:position::bigint
      AND c.event_seq=:event_seq::integer AND c.consumer=:consumer::text
      AND c.workflow_id=:workflow_id::text AND c.state='open'
      AND o.epoch=:epoch::integer AND o.type=:event_type::text AND o.id=:event_id::uuid
      AND o.payload_state='present'
    RETURNING consumer,partition_no,ready_at
)
INSERT INTO access.effect_delivery_home AS h (consumer,partition_no,next_attempt)
SELECT consumer,partition_no,ready_at FROM offered
ON CONFLICT (consumer,partition_no) DO UPDATE
    SET next_attempt=CASE WHEN h.lease IS NULL THEN least(h.next_attempt, excluded.next_attempt)
                          ELSE h.next_attempt END
RETURNING partition_no;
