-- The issuer still has a writer until the original continuation is retired.
-- Main's owner locks the original projected tombstone in this transaction.
WITH root AS MATERIALIZED (
  SELECT e.route, e.account_id, e.version, e.at, o.receipt_id,
         :projected::boolean AS projected
  FROM access.erasure e
  JOIN access.account a USING (route, account_id)
  JOIN access.auth_erasure_obligation o USING (route, account_id, version, at)
  WHERE e.route = :route::integer AND e.account_id = :account_id::uuid
    AND e.version = :version::integer AND e.at = :at::timestamptz
    AND o.partition_no = :route::integer / 16 AND o.receipt_id IS NOT NULL
    AND a.state = 'deleted' AND a.authn_fenced AND a.minimum_authn_epoch >= o.minimum_authn_epoch
  FOR SHARE OF e, a, o
), observed AS MATERIALIZED (
  SELECT root.*, CASE WHEN NOT projected
    THEN access.lock_current_auth_receiving_closure(route, account_id, version, at) END AS closure
  FROM root
)
SELECT receipt_id AS "receiptId"
FROM observed x
WHERE NOT EXISTS (SELECT FROM access.account_discovery_intent i WHERE i.account_id = x.account_id)
  AND NOT EXISTS (SELECT FROM access.account_discovery_claim_intent i WHERE i.account_id = x.account_id)
  -- Retiring the last handle emits a fresh claim intent in that same transaction.
  AND NOT EXISTS (SELECT FROM access.handle_claim h WHERE h.account_id = x.account_id)
  AND (projected OR (
  closure->>'sourceReceiptId' = receipt_id::text
  AND closure->>'continuationId' IS NOT NULL
  AND NOT EXISTS (
    SELECT FROM access.committed_continuation c
    WHERE c.route = x.route AND c.continuation_id = (x.closure->>'continuationId')::uuid
  )
  AND NOT EXISTS (
    SELECT FROM access.lifecycle_handle_operation h
    WHERE h.route = x.route AND h.account_id = x.account_id AND h.state = 'published'
  )
  AND NOT EXISTS (
    SELECT FROM access.organization_close w
    WHERE w.route = x.route AND w.organization_id = x.account_id AND NOT w.complete
  )
  -- Closing a different organization can still consume a former membership.
  -- Its normal Access cleanup removes this indexed role once the page is safe.
  AND NOT EXISTS (SELECT FROM access.organization_member m WHERE m.member_account_id = x.account_id)
))
LIMIT 1;
