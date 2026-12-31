-- The immutable obligation survives retirement of the original fence receipt.
-- Lock the same Account barrier and source slot when admitting native work.
SELECT a.kind, c.step, c.complete,
       EXISTS (
         SELECT FROM access.erasure_native_progress p
         WHERE (p.route, p.account_id, p.version) = (e.route, e.account_id, e.version)
       ) AS "hasProgress",
       EXISTS (
         SELECT FROM core.preference_history_job j
         WHERE j.account_route = e.route AND j.account_id = e.account_id AND j.barrier_id = e.account_id
           AND j.partition_no = b.partition_no AND j.barrier_version = e.version AND j.barrier_at = e.at::text
       ) AS "hasHistory"
FROM access.erasure e
JOIN access.account a USING (route, account_id)
JOIN access.auth_erasure_obligation o USING (route, account_id, version, at)
JOIN core.outbox b ON b.partition_no = o.partition_no
LEFT JOIN access.organization_close c
  ON c.route = e.route AND c.organization_id = e.account_id AND c.receipt_id = o.receipt_id
WHERE e.route = :route::integer AND e.account_id = :account_id::uuid AND e.version = 1
  AND o.partition_no = :partition_no::integer AND o.minimum_authn_epoch = :floor::bigint
  AND o.receipt_id = :receipt_id::uuid AND a.state = 'deleted' AND a.authn_fenced
  AND a.minimum_authn_epoch >= o.minimum_authn_epoch
  AND b.epoch = :epoch::integer AND b.position = :position::bigint AND b.event_seq = 0
  AND b.id = :event_id::uuid AND b.subject = e.account_id::text
  AND b.type = 'com.rezics.access.account-tombstoned.v1' AND b.payload_state = 'present'
  AND b.data = :payload::jsonb
  -- Only organization tombstones publish a second account update.
  AND CASE WHEN a.kind = 'organization' THEN
    b.event_count = 2 AND EXISTS (
      SELECT FROM core.outbox u
      WHERE u.partition_no = b.partition_no AND u.position = b.position
        AND u.epoch = b.epoch AND u.event_seq = 1 AND u.event_count = 2
        AND u.id = :companion_id::nullable(uuid) AND u.id <> b.id
        AND u.type = 'com.rezics.access.account-updated.v1' AND u.payload_state = 'present'
        AND u.subject = b.subject AND u.data = jsonb_build_object('accountId', e.account_id)
      FOR SHARE OF u
    )
    ELSE b.event_count = 1 AND :companion_id::nullable(uuid) IS NULL END
LIMIT 1
FOR UPDATE OF e
FOR SHARE OF a, o, b;
