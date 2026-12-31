WITH completed AS (
    UPDATE core.history_event_consumer c SET state='completed', coordinate_only=true
    WHERE c.partition_no=:partition_no::integer AND c.position=:position::bigint
      AND c.event_seq=:event_seq::integer AND c.consumer=:consumer::text
      AND c.workflow_id=:workflow_id::text AND c.state='open'
    RETURNING partition_no,position,event_seq,consumer
)
DELETE FROM access.effect_delivery d USING completed c
WHERE (d.partition_no,d.position,d.event_seq,d.consumer)=(c.partition_no,c.position,c.event_seq,c.consumer)
RETURNING d.partition_no;
