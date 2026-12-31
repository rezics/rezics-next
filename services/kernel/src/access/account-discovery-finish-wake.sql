-- The relay grants this callback only a fresh slot in its own transaction.
-- Match the original event as well as the exact consumer and workflow.
UPDATE core.history_event_consumer AS c
SET state = 'completed', coordinate_only = true
FROM core.outbox AS o
WHERE c.partition_no = :partition_no::integer AND c.position = :position::bigint AND c.event_seq = :event_seq::integer
  AND c.consumer = :consumer::text AND c.workflow_id = :workflow_id::text AND c.state = 'open'
  AND o.partition_no = :partition_no::integer AND o.position = :position::bigint AND o.event_seq = :event_seq::integer
  AND o.epoch = :epoch::integer AND o.id = :event_id::uuid AND o.type = :event_type::text
  AND o.payload_state = 'present'
RETURNING c.workflow_id;
