-- A terminal cleanup originates only from this immutable account's actual
-- Access deletion and original home event. A missing owner is not a no-op.
SELECT true AS confirmed
FROM access.erasure e
JOIN access.account a USING(route,account_id)
JOIN core.outbox o ON o.partition_no=(e.route >> 4)
WHERE e.route=:route::integer AND e.account_id=:account_id::uuid AND e.version=1
  AND a.state='deleted' AND a.authn_fenced
  AND o.epoch=:epoch::integer AND o.position=:position::text::bigint AND o.id=:event_id::uuid
  AND o.type='com.rezics.access.account-tombstoned.v1' AND o.subject=e.account_id::text
  AND o.payload_state='present' AND o.data->>'accountId'=e.account_id::text
LIMIT 1 FOR SHARE OF e,a,o;
