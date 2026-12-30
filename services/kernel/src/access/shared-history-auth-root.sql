-- unbound: the partition-ordered Auth ledger has a unique (route, account_id) key on this same derived home.
SELECT o.minimum_authn_epoch::text AS "minimumAuthnEpoch", o.receipt_id AS "receiptId"
FROM access.account a
JOIN access.erasure e USING (route, account_id)
JOIN access.auth_erasure_obligation o USING (route, account_id)
WHERE a.route = :route AND a.account_id = :account_id::uuid AND a.state = 'deleted' AND a.authn_fenced
  AND o.partition_no = :route / 16
  AND a.minimum_authn_epoch >= o.minimum_authn_epoch AND o.minimum_authn_epoch IS NOT NULL AND o.receipt_id IS NOT NULL
  AND e.version = :version AND e.at = :at::text::timestamptz AND o.version = e.version AND o.at = e.at
LIMIT 1 FOR SHARE OF a, e, o;
