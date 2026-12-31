-- Select the first reserved coordinate before consulting History. A missing
-- receipt or payload must hold this lane, never skip to a later sibling.
WITH first_slot AS MATERIALIZED (
  SELECT partition_no, position, event_seq, consumer
  FROM community.effect_delivery
  WHERE partition_no = :partition_no::integer AND consumer = :consumer::text
    AND EXISTS (
      SELECT FROM community.worker_page
      WHERE task = 'effect' AND partition_no = :partition_no::integer AND locator = :consumer::text
        AND lease = :lease::uuid
    )
  ORDER BY position, event_seq LIMIT 1
)
SELECT s.position, s.event_seq, c.workflow_id, o.epoch, o.subject, o.data, o.id, o.type,
       to_char(o.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS recorded
FROM first_slot s
LEFT JOIN core.history_event_consumer c
  ON (c.partition_no, c.position, c.event_seq, c.consumer) = (s.partition_no, s.position, s.event_seq, s.consumer)
 AND c.state = 'open'
LEFT JOIN core.outbox o
  ON (o.partition_no, o.position, o.event_seq) = (s.partition_no, s.position, s.event_seq)
 AND o.payload_state = 'present'
LIMIT 1;
