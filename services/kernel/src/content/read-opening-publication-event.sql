SELECT o.subject, o.data, o.event_seq, w.transaction_id,
       to_char(o.recorded_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS occurred_at
FROM core.outbox o
JOIN editorial.write_basis w USING (partition_no, position, epoch)
WHERE o.partition_no = :partition_no::integer AND o.position = :position::bigint
  AND o.epoch = :epoch::integer AND o.id = :event_id::uuid
  AND o.type = 'com.rezics.content.post.published.v1' AND o.payload_state = 'present'
  AND w.principal_kind = 'account' AND w.principal_id::text = o.data->>'actorId'
LIMIT 2;
