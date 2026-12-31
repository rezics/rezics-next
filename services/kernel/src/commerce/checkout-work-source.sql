-- A pre-conversion effect may hand off its own original only. It cannot supply
-- a new order, event, or transaction list or change the old SDK proof.
SELECT c.state = 'open' AS pending
FROM core.outbox o JOIN core.history_event_consumer c USING (partition_no,position,event_seq)
WHERE o.partition_no = :home::integer AND o.position = :position::text::bigint
  AND o.subject = :subject::text AND o.epoch = :epoch::integer AND o.id = :id::uuid AND o.type = :type::text
  AND o.payload_state = 'present' AND o.data = :data::jsonb AND c.consumer = :consumer::text
LIMIT 1;
