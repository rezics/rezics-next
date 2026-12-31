-- The present response established session identity before receipt minimization.
-- Follow this exact transaction, including original Website identity and epoch.
-- A second receipt is ambiguous even when both carry authorized command kinds.
SELECT r.command_kind, r.idempotency_key
FROM core.outbox o
JOIN editorial.write_basis b USING(partition_no,epoch,position)
JOIN core.receipt r USING(partition_no,epoch,position,transaction_id,principal_kind,principal_id)
WHERE o.partition_no=:partition_no::integer AND o.position=:position::text::bigint
  AND o.event_seq=0 AND o.event_count=1 AND o.history_roles=1
  AND o.type='com.rezics.library.progress_session.updated.v1'
  AND (o.payload_state='present' AND o.subject=:account_id::uuid::text OR
       o.payload_state='minimized' AND o.subject IS NULL AND o.data='{}'::jsonb)
  AND b.principal_kind='account' AND b.principal_id=:account_id::uuid
  AND b.client_id=:website::text AND b.requested_by IS NULL
  AND r.history_roles=1 AND r.payload_state='minimized' AND r.response='null'::jsonb
  AND r.command_kind IN ('progress_session.start','progress_session.record')
  AND octet_length(r.idempotency_key) <= 51
  AND EXISTS (
    SELECT 1 FROM core.consumer_checkpoint c
    WHERE c.partition_no=o.partition_no AND c.consumer='effects' AND c.epoch=o.epoch
      AND c.position>=o.position FOR SHARE OF c
  )
  AND NOT EXISTS (
    SELECT FROM core.history_event_consumer c
    WHERE c.partition_no=o.partition_no AND c.position=o.position AND c.event_seq=o.event_seq
  )
LIMIT 2 FOR SHARE OF o,b,r;
