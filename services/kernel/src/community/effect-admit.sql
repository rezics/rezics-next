-- A relay-provided fresh slot must still refer to this exact committed
-- event, including its position within the envelope.
WITH original AS MATERIALIZED (
  SELECT c.partition_no, c.position, c.event_seq, c.consumer, c.workflow_id
  FROM core.history_event_consumer c
  JOIN core.outbox o USING (partition_no, position, event_seq)
  WHERE c.partition_no = :partition_no::integer AND c.position = :position::bigint
    AND c.event_seq = :event_seq::integer AND c.consumer = :consumer::text
    AND c.workflow_id = :workflow::text AND c.state = 'open'
    AND o.epoch = :epoch::integer AND o.id = :event_id::uuid
    AND o.type = :event_type::text AND o.payload_state = 'present'
    AND o.subject IS NOT DISTINCT FROM :subject::nullable(text)
    AND o.recorded_at = :recorded::timestamptz AND o.data = :data::jsonb
), direct AS (
  UPDATE core.history_event_consumer c SET state = 'completed', coordinate_only = true
  FROM original o
  WHERE :direct::boolean AND c.workflow_id = o.workflow_id AND c.state = 'open'
  RETURNING c.workflow_id
), reserved AS (
  INSERT INTO community.effect_delivery (partition_no, position, event_seq, consumer)
  SELECT partition_no, position, event_seq, consumer FROM original
  WHERE NOT :direct::boolean
  RETURNING consumer
)
SELECT EXISTS (SELECT FROM reserved) OR EXISTS (SELECT FROM direct) AS admitted;
