-- unbound: one indexed Platform home and one page of same-home identity, delivery and terminal receipt probes.
-- Bound the native scan before consulting erasure history. Do not filter an
-- undelivered tombstone away: its position stops the caller's entire page.
WITH window_rows AS MATERIALIZED (
  SELECT route, account_id, kind, state, authn_fenced, operator_account_id, minimum_authn_epoch,
         handle, display_name,
         transaction_id, fence_receipt_id, discovery_revision
  FROM access.account
  WHERE (route >> 4) = :partition_no::integer AND discovery_revision > :after_revision::bigint
  ORDER BY discovery_revision
  LIMIT :page_size::integer
)
SELECT w.account_id AS "accountId", w.kind, w.state,
       w.authn_fenced AS fenced,
       CASE WHEN w.state IN ('active','suspended') THEN jsonb_build_object(
         'handle', w.handle, 'displayName', w.display_name,
         'automated', w.operator_account_id IS NOT NULL
       ) END AS attribution,
       w.minimum_authn_epoch::text AS "minimumAuthnEpoch",
       w.transaction_id AS "transactionId", w.discovery_revision::text AS revision,
       d.pending_actor IS NOT NULL AS blocked,
       CASE WHEN e.version IS NOT NULL THEN jsonb_build_object(
         'route', w.route, 'accountId', w.account_id, 'version', e.version, 'at', e.at::text,
         'minimumAuthnEpoch', o.minimum_authn_epoch::text, 'receiptId', o.receipt_id,
         'priorOperatorAccountId', f.prior_operator_account_id, 'transactionId', f.transaction_id,
         'retiredBeforeEnrollment', f.transaction_id IS NULL AND e.completed_at IS NOT NULL
           AND EXISTS (
             SELECT FROM access.main_erasure_receiving g
             WHERE g.partition_no = 0 AND g.singleton AND g.enrolled_at > e.completed_at
           )
           AND NOT EXISTS (
             SELECT FROM access.main_erasure_evidence a WHERE a.route = w.route AND a.account_id = w.account_id
           )
           AND NOT EXISTS (
             SELECT FROM access.erasure_late_item l
             WHERE l.route = w.route AND l.account_id = w.account_id AND l.resolved_at IS NULL
           )
       ) WHEN x.transaction_id = w.transaction_id THEN to_jsonb('registration-expired'::text)
       END AS erasure
FROM window_rows w
LEFT JOIN LATERAL (
  SELECT pending_actor FROM access.main_authority_decision
  WHERE w.state = 'deleted' AND pending_actor = w.account_id LIMIT 1
) d ON true
LEFT JOIN LATERAL (
  SELECT version, at, completed_at FROM access.erasure
  WHERE w.state = 'deleted' AND route = w.route AND account_id = w.account_id LIMIT 1
) e ON true
LEFT JOIN LATERAL (
  SELECT minimum_authn_epoch, receipt_id FROM access.auth_erasure_obligation
  WHERE route = w.route AND account_id = w.account_id AND partition_no = :partition_no
    AND version = e.version AND at = e.at LIMIT 1
) o ON true
LEFT JOIN LATERAL (
  SELECT prior_operator_account_id, transaction_id FROM access.lifecycle_fence_receipt
  WHERE route = w.route AND account_id = w.account_id AND receipt_id = o.receipt_id
    AND kind = 'tombstone' AND minimum_authn_epoch = o.minimum_authn_epoch LIMIT 1
) f ON true
LEFT JOIN LATERAL (
  SELECT x.transaction_id
  FROM access.lifecycle_registration_expiry x
  JOIN access.lifecycle_fence_receipt r ON r.route = x.route AND r.account_id = x.account_id
    AND r.receipt_id = w.fence_receipt_id AND r.kind = 'tombstone'
    AND r.minimum_authn_epoch = w.minimum_authn_epoch AND r.transaction_id = x.transaction_id
  WHERE w.state = 'deleted' AND e.version IS NULL AND x.route = w.route AND x.account_id = w.account_id LIMIT 1
) x ON true
ORDER BY w.discovery_revision;
