-- Only the relay's unique workflow receipt selects an event_seq. Two
-- same-type siblings at a single position can point to different subjects.
SELECT c.state,c.coordinate_only AS "coordinateOnly",o.payload_state AS "payloadState",o.subject,
       o.data->>'id' AS target,o.data->>'kind' AS kind,o.data->>'accountId' AS "accountId",
       CASE WHEN c.consumer='semantic_canonical_generation'
              AND o.type='com.rezics.semantic.canonical-generation.continuation.v1'
            THEN o.data END AS continuation,
       CASE WHEN c.consumer='identity_rating_repair_continuation' AND o.type IN ('com.rezics.semantic.identity-rating-repair.continuation.v1',
                            'com.rezics.semantic.identity-rating-repair.wake.v1')
            THEN o.data END AS repair,
       CASE WHEN o.type='com.rezics.semantic.erasure.locator-scheduled.v1'
              AND o.event_count=1 AND o.event_seq=0 AND o.subject IS NULL
              AND o.data->>'position' ~ '^[1-9][0-9]{0,18}$' THEN (
         SELECT d.source_position::text
         FROM semantic.erasure_delivery d
         JOIN access.erasure_locator_work w ON w.workflow_id=c.workflow_id AND w.effect=c.consumer
         WHERE (d.partition_no,d.source_position)=(o.partition_no,(o.data->>'position')::bigint)
           AND d.source_position<o.position AND o.data=jsonb_build_object('position',d.source_position::text)
           AND c.consumer='semantic_erasure_locator' AND w.state IN ('open','done')
       ) END AS "locatorPosition"
FROM core.history_event_consumer c
JOIN core.outbox o ON (o.partition_no,o.position,o.event_seq)=(c.partition_no,c.position,c.event_seq)
WHERE c.workflow_id=:workflow_id::text AND c.consumer=:consumer::text
  AND c.workflow_id='fx:'||o.epoch||':'||o.partition_no||':'||o.position||':'||o.event_seq||':'||c.consumer
  AND lpad(o.position::text,19,'0')=:position::text AND o.type=:event_type::text
  AND 'urn:rezics:log:'||o.partition_no||'.'||o.epoch=:source::text
LIMIT 1;
