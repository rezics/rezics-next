INSERT INTO semantic.ordinary_link_delivery (
  partition_no, origin_epoch, origin_position, envelope_id, page_key,
  receiver_partition, receiver_epoch, receiver_position, receiver_transaction_id
)
SELECT original.partition_no, original.epoch, original.position, original.id, :page_key::text,
       receiver.partition_no, receiver.epoch, receiver.position + 1, :transaction_id::uuid
FROM core.partition AS receiver CROSS JOIN core.outbox AS original
WHERE receiver.partition_no = :receiver::integer AND receiver.write_state = 'active'
  AND (original.partition_no, original.epoch, original.position, original.event_seq, original.id) =
      (:partition::integer, :epoch::integer, :position::text::bigint, 0, :envelope_id::uuid)
  AND NOT EXISTS (
    SELECT FROM core.outbox AS slot
    WHERE (slot.partition_no, slot.epoch, slot.position) = (original.partition_no, original.epoch, original.position)
      AND slot.type = 'com.rezics.semantic.links.changed.v1' AND slot.payload_state <> 'present'
  )
ON CONFLICT DO NOTHING
RETURNING page_key;
