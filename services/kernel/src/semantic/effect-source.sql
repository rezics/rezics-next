-- Only the relay's unique workflow receipt selects an event_seq. Two
-- same-type siblings at a single position can point to different subjects.
SELECT c.state,c.coordinate_only AS "coordinateOnly",o.payload_state AS "payloadState",o.subject,
       o.data->>'id' AS target,o.data->>'kind' AS kind,o.data->>'accountId' AS "accountId",
       CASE WHEN o.type='com.rezics.semantic.identity-rating-repair.continuation.v1'
            THEN o.data END AS repair
FROM core.history_event_consumer c
JOIN core.outbox o ON (o.partition_no,o.position,o.event_seq)=(c.partition_no,c.position,c.event_seq)
WHERE c.workflow_id=:workflow_id::text AND c.consumer=:consumer::text
  AND o.position=:position::text::bigint AND o.type=:event_type::text
  AND 'urn:rezics:log:'||o.partition_no||'.'||o.epoch=:source::text
LIMIT 1;
