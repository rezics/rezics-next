INSERT INTO community.account_erasure_progress (route,account_id,phase,erased_at)
SELECT a.route,a.account_id,'close',e.at
FROM access.account a JOIN access.erasure e USING (route,account_id)
JOIN core.outbox o ON o.partition_no = :partition::integer AND o.position = :position::bigint
  AND o.id = :event_id::uuid AND o.epoch = :event_epoch::integer
JOIN access.lifecycle_fence_receipt f ON f.route = a.route AND f.account_id = a.account_id
  AND f.receipt_id = (o.data->>'receiptId')::uuid AND f.kind = 'tombstone'
  AND f.minimum_authn_epoch = (o.data->>'minimumAuthnEpoch')::bigint AND a.minimum_authn_epoch >= f.minimum_authn_epoch
WHERE a.route = :route::integer AND a.account_id = :account_id::uuid AND e.version = 1
  AND a.state = 'deleted' AND a.authn_fenced AND o.type = 'com.rezics.access.account-tombstoned.v1'
  AND o.subject = a.account_id::text AND o.data = :data::jsonb AND o.recorded_at = :time::timestamptz
  AND NOT EXISTS (SELECT FROM access.erasure_acknowledgement ack
    WHERE ack.route = a.route AND ack.account_id = a.account_id AND ack.participant = 'community')
ON CONFLICT (route,account_id) DO NOTHING;
