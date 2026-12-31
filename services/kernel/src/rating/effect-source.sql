-- workflow_id is unique across consumer slots. Position alone cannot distinguish
-- multiple votes of the same type written by one identity repair command.
SELECT c.state,c.coordinate_only AS "coordinateOnly",o.payload_state AS "payloadState",o.id,o.subject,o.data,
       to_char(o.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "time"
FROM core.history_event_consumer c
JOIN core.outbox o USING(partition_no,position,event_seq)
WHERE c.workflow_id=:workflow_id::text AND c.consumer=:consumer::text
  AND o.position=:position::text::bigint AND o.type=:event_type::text
  AND 'urn:rezics:log:'||o.partition_no||'.'||o.epoch=:source::text
LIMIT 1;
