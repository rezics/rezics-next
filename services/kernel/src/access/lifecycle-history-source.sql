-- The immutable command coordinates survive minimization by another party.
-- A terminal checkpoint alone cannot release an outstanding effect reader.
SELECT r.command_kind, r.principal_id, r.idempotency_key, r.history_kind_id::text AS kind_id,
       r.history_roles AS receipt_roles, r.transaction_id,
       e.type AS event_type, e.event_count, e.history_roles AS event_roles,
       first_event.type AS first_type, first_event.subject,
       CASE WHEN first_event.payload_state = 'present' THEN first_event.data ELSE r.response END AS original
FROM editorial.write_basis b
JOIN core.receipt r USING (partition_no, transaction_id, epoch, position, principal_kind, principal_id)
JOIN core.outbox first_event USING (partition_no, epoch, position)
JOIN core.outbox e USING (partition_no, epoch, position)
JOIN core.consumer_checkpoint d ON d.partition_no = b.partition_no AND d.consumer = 'effects'
WHERE b.partition_no = :partition_no::integer AND b.position = :position::bigint
  AND b.principal_kind = 'account' AND first_event.event_seq = 0
  AND e.event_seq = :event_seq::integer AND e.event_count = first_event.event_count
  AND first_event.history_roles = r.history_roles
  AND (r.payload_state = 'minimized' OR first_event.payload_state = 'minimized' OR r.response = first_event.data
    -- The reversal's original event carries the operator page key separately.
    OR (r.command_kind = 'access.account.reinstate'
      AND first_event.data = r.response || jsonb_build_object('continuationOperationKey', 'reinstate:' || (r.response->>'receiptId'))))
  AND d.position >= b.position AND d.epoch >= b.epoch
  AND NOT EXISTS (
    SELECT FROM core.history_event_consumer c
    WHERE c.partition_no = b.partition_no AND c.position = b.position AND c.state = 'open'
  )
LIMIT 2 FOR SHARE OF r, b, first_event, e, d;
