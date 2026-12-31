-- Select the head before validating it. A missing or suppressed original
-- cannot be skipped in favour of a later transition in the same stream.
WITH head AS MATERIALIZED (
  SELECT d.* FROM rating.delivery d
  WHERE d.partition_no=:partition_no::integer AND d.consumer=:consumer::text
  ORDER BY d.position,d.event_seq LIMIT 1
)
SELECT d.position::text AS "position",d.event_seq AS "eventSeq",d.epoch,d.progress,
       h.workflow_id AS "workflowId",o.id,o.type,o.subject,o.data,
       to_char(o.recorded_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "time"
FROM head d
JOIN rating.delivery_lane l USING(partition_no,consumer)
JOIN core.history_event_consumer h USING(partition_no,position,event_seq,consumer)
JOIN core.outbox o USING(partition_no,position,event_seq)
JOIN core.partition p USING(partition_no)
WHERE l.lease=:lease::uuid AND h.state='open' AND NOT h.coordinate_only
  AND o.payload_state='present' AND o.epoch=d.epoch AND o.id=d.event_id
  AND p.write_state='active' AND p.moved_to IS NULL AND p.epoch=d.epoch AND p.position>=d.position
LIMIT 1;
