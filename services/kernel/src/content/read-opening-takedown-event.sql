SELECT o.data, w.transaction_id
FROM core.outbox o
JOIN editorial.write_basis w USING (partition_no, position, epoch)
WHERE o.partition_no = :partition_no::integer AND o.position = :position::bigint
  AND o.epoch = :epoch::integer AND o.id = :event_id::uuid
  AND o.type = 'com.rezics.content.moderation.takedown.v1'
  AND o.payload_state = 'present' AND o.subject IS NULL AND w.principal_kind = 'account'
LIMIT 2;
