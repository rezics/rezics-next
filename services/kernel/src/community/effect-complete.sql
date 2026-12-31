-- Only the lease which finished this slot can release its original payload.
WITH lane AS (
  SELECT partition_no, locator
  FROM community.worker_page
  WHERE task = 'effect' AND partition_no = :partition_no::integer AND locator = :consumer::text
    AND lease = :lease::uuid
  FOR UPDATE
), completed AS (
  UPDATE core.history_event_consumer c SET state = 'completed', coordinate_only = true
  FROM lane l
  WHERE c.partition_no = l.partition_no AND c.consumer = l.locator
    AND c.position = :position::bigint AND c.event_seq = :event_seq::integer
    AND c.workflow_id = :workflow::text AND c.state = 'open'
  RETURNING c.partition_no, c.position, c.event_seq, c.consumer
), removed AS (
  DELETE FROM community.effect_delivery d USING completed c
  WHERE (d.partition_no, d.position, d.event_seq, d.consumer) =
        (c.partition_no, c.position, c.event_seq, c.consumer)
  RETURNING d.consumer
)
SELECT EXISTS (SELECT FROM removed) AS finished;
