WITH original AS MATERIALIZED (
SELECT a.route,a.account_id,e.at
FROM access.account a JOIN access.erasure e USING (route,account_id)
JOIN core.outbox o ON o.partition_no = :partition::integer AND o.position = :position::bigint
  AND o.id = :event_id::uuid AND o.epoch = :event_epoch::integer
JOIN access.lifecycle_fence_receipt f ON f.route = a.route AND f.account_id = a.account_id
  AND f.receipt_id = (o.data->>'receiptId')::uuid AND f.kind = 'tombstone'
  AND f.minimum_authn_epoch = (o.data->>'minimumAuthnEpoch')::bigint AND a.minimum_authn_epoch >= f.minimum_authn_epoch
WHERE a.route = :route::integer AND a.account_id = :account_id::uuid AND e.version = 1
  AND a.state = 'deleted' AND a.authn_fenced AND o.type = 'com.rezics.access.account-tombstoned.v1'
  AND o.subject = a.account_id::text AND o.data = :data::jsonb AND o.recorded_at = :time::timestamptz
), admitted AS (
  INSERT INTO content.account_erasure_progress(route,account_id,phase,erased_at)
  SELECT route,account_id,'close',at FROM original
  WHERE NOT EXISTS (SELECT FROM access.erasure_acknowledgement ack
    WHERE ack.route=:route::integer AND ack.account_id=:account_id::uuid AND ack.participant IN ('content','delivery'))
  ON CONFLICT (route,account_id) DO NOTHING
  RETURNING job_id,phase
)
SELECT job_id::text AS job_id,phase FROM admitted
UNION ALL
SELECT p.job_id::text,p.phase FROM content.account_erasure_progress p
JOIN original o ON o.route=p.route AND o.account_id=p.account_id AND o.at=p.erased_at
WHERE p.route=:route::integer AND p.account_id=:account_id::uuid;
