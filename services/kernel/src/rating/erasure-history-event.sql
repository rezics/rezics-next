-- Physical delivery and source-slot custody are distinct. A previous payload-
-- bearing DBOS receipt, even a completed one, still needs its own retirement.
SELECT o.payload_state AS "payloadState", o.subject,o.data
FROM core.outbox o
JOIN core.partition p ON p.partition_no=o.partition_no AND p.epoch=o.epoch
  AND p.write_state='active' AND p.position>=o.position
JOIN core.consumer_checkpoint effects ON effects.partition_no=o.partition_no
  AND effects.epoch=o.epoch AND effects.consumer='effects' AND effects.position>=o.position
WHERE (o.partition_no,o.position,o.event_seq)=(:partition_no::integer,:position::text::bigint,:event_seq::integer)
  AND o.type=:event_type::text AND o.history_roles=:owner_count::integer
  AND (o.payload_state='present' OR (o.payload_state='minimized' AND o.subject IS NULL AND o.data='{}'::jsonb))
  AND (NOT :ballot::boolean OR EXISTS (
    SELECT FROM core.consumer_checkpoint b
    WHERE b.partition_no=o.partition_no AND b.epoch=o.epoch
      AND b.consumer='rating_classification_ballot' AND b.position>=o.position
    FOR SHARE OF b
  ))
  AND (NOT :vote::boolean OR EXISTS (
    SELECT FROM core.history_event_consumer v
    WHERE (v.partition_no,v.position,v.event_seq)=(o.partition_no,o.position,o.event_seq)
      AND v.consumer='rating_aggregate' AND v.state='completed' AND v.coordinate_only
    FOR SHARE OF v
  ))
  AND NOT EXISTS (
    SELECT FROM core.history_event_consumer c
    WHERE (c.partition_no,c.position,c.event_seq)=(o.partition_no,o.position,o.event_seq)
      AND NOT ((:vote::boolean AND c.consumer='rating_aggregate') OR
               (:continuation::boolean AND c.consumer IN ('identity_rating_repair_continuation','semantic_erasure_locator')))
  )
LIMIT 1 FOR SHARE OF o,p,effects;
