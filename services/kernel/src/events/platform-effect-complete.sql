-- No workflow ever receives the event payload. A concurrent insertion wins
-- only if its disposition and source identity are exactly the same.
WITH admitted AS (
  INSERT INTO core.history_event_consumer
    (partition_no, position, event_seq, consumer, workflow_id, state, coordinate_only)
  VALUES (:partition_no::integer, :position::bigint, 0, :consumer::text, :workflow_id::text, 'completed', true)
  ON CONFLICT (partition_no, position, event_seq, consumer) DO NOTHING
  RETURNING 1
)
SELECT EXISTS (SELECT FROM admitted) OR EXISTS (
  SELECT FROM core.history_event_consumer
  WHERE partition_no = :partition_no AND position = :position AND event_seq = 0 AND consumer = :consumer
    AND workflow_id = :workflow_id AND state = 'completed' AND coordinate_only
) AS received;
