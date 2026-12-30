-- The transfer has to be the actual tombstone on its original envelope.
-- The same point is available to old effect deliveries. Family admission
-- creates no definition, source cut, proof or acknowledgement.
SELECT core.history_family_admit('imports', e.route, e.account_id)::text AS admitted
FROM access.erasure e JOIN access.account a USING(route,account_id)
JOIN core.outbox o ON o.partition_no = (e.route >> 4)
JOIN core.history_event_consumer c USING(partition_no,position,event_seq)
WHERE e.route = :route::integer AND e.account_id = :account_id::uuid
  AND e.version = 1 AND a.state = 'deleted' AND a.authn_fenced
  AND o.position = :position::text::bigint AND o.id = :event_id::uuid
  AND o.epoch = :epoch::integer AND o.type = 'com.rezics.access.account-tombstoned.v1'
  AND o.subject = e.account_id::text AND o.data->>'accountId' = e.account_id::text
  AND c.consumer = 'imports_erasure'
LIMIT 1;
