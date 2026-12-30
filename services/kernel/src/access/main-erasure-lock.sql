-- unbound: one route, its anchored Auth obligation, exact active home and pending delivery index.
-- The original receipt and floor survive removal of transient fence receipts.
-- Lock the exact deletion root before inspecting late work or acknowledgements.
SELECT e.at::text AS at, e.workflow_until::text AS "workflowUntil",
       o.receipt_id AS "receiptId", o.minimum_authn_epoch::text AS "minimumAuthnEpoch"
FROM access.erasure e
JOIN access.account a USING (route, account_id)
JOIN access.auth_erasure_obligation o ON (o.route,o.account_id,o.version,o.at)=(e.route,e.account_id,e.version,e.at)
JOIN core.partition p ON p.partition_no = o.partition_no
WHERE e.route = :route::integer AND e.account_id = :account_id::uuid
  AND e.version = :version::integer AND e.at = :at::timestamptz
  AND a.state = 'deleted' AND a.authn_fenced AND a.minimum_authn_epoch >= o.minimum_authn_epoch
  AND o.receipt_id IS NOT NULL AND p.write_state = 'active'
  AND NOT EXISTS (SELECT 1 FROM access.main_authority_decision WHERE pending_actor = :account_id)
LIMIT 1 FOR UPDATE OF e FOR SHARE OF a,o,p;
