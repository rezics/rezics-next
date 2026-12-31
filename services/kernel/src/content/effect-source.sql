-- The receipt identifies the exact sibling in a committed envelope. A
-- same-type event at the same position must never supply another slot's data.
SELECT c.state, c.coordinate_only AS "coordinateOnly", o.payload_state AS "payloadState",
       o.id, o.subject, o.data,
       to_char(o.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS time
FROM core.history_event_consumer c
JOIN core.outbox o ON (o.partition_no,o.position,o.event_seq) = (c.partition_no,c.position,c.event_seq)
WHERE c.workflow_id = :workflow_id::text AND c.consumer = :consumer::text
  AND c.workflow_id = 'fx:'||o.epoch||':'||o.partition_no||':'||o.position||':'||o.event_seq||':'||c.consumer
  AND o.event_seq < o.event_count AND o.type = :event_type::text
  AND lpad(o.position::text,19,'0') = :position::text
  AND 'urn:rezics:log:'||o.partition_no||'.'||o.epoch = :source::text
LIMIT 1;
