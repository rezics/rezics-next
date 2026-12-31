-- Platform and combined stores can also deliver account events. Only the
-- private projection produces this exact source coordinate on Main.
SELECT (c.source_epoch, c.revision) >= (d.source_epoch, d.revision)
   AND o.epoch = d.epoch AND o.event_count = d.event_count
   AND o.type IN ('com.rezics.access.account-updated.v1', 'com.rezics.access.account-tombstoned.v1')
   AND (
     (o.payload_state = 'minimized' AND o.subject IS NULL AND o.data = '{}'::jsonb)
     OR (o.payload_state = 'present' AND o.subject = o.data->>'accountId'
         AND (o.subject = :account_id::uuid::text OR (
           o.type = 'com.rezics.access.account-tombstoned.v1' AND o.data->>'priorOperatorAccountId' = :account_id::uuid::text
         )))
   ) AS ready
FROM access.main_lifecycle_delivery d
JOIN access.main_lifecycle_checkpoint c USING (partition_no)
JOIN core.outbox o USING (partition_no, position)
WHERE d.partition_no = :partition_no::integer AND d.position = :position::bigint
  AND o.event_seq = :event_seq::integer
LIMIT 1 FOR SHARE OF d, c, o;
