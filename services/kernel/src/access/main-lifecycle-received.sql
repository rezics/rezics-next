-- unbound: the Auth obligation has a unique route/account key and a separate home ordinal primary key.
-- The original obligation and root survive minimization. Reading them can
-- confirm a repeated terminal notification without recreating a retired
-- fence receipt, lifecycle event, profile or discovery intent.
SELECT a.account_id
FROM access.account a
WHERE a.route = :route::integer AND a.account_id = :account_id::uuid
  AND a.state = 'deleted' AND a.authn_fenced AND a.kind = :kind::text
  AND CASE WHEN :expired::boolean THEN
    a.transaction_id = :transaction_id::uuid AND a.fence_receipt_id IS NULL AND a.minimum_authn_epoch = :floor::bigint
    AND NOT EXISTS (
      SELECT FROM access.erasure e WHERE e.route = :route AND e.account_id = :account_id
    )
  ELSE EXISTS (
    SELECT FROM access.erasure e
    JOIN access.auth_erasure_obligation o ON o.route = :route AND o.account_id = :account_id AND o.partition_no = :route / 16
    WHERE e.route = :route AND e.account_id = :account_id
      AND e.version = :version::integer AND e.at = :at::nullable(timestamptz)
      AND (o.version, o.at) = (e.version, e.at)
      AND o.receipt_id = :receipt_id::nullable(uuid) AND o.minimum_authn_epoch = :floor::bigint
      AND a.minimum_authn_epoch >= o.minimum_authn_epoch
  ) END
LIMIT 1;
