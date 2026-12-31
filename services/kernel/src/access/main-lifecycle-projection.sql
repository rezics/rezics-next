-- Only this terminal projection can replace the issuer's handoff on Main.
SELECT d.position
FROM access.auth_erasure_obligation o
JOIN access.main_lifecycle_delivery d ON d.partition_no = o.partition_no AND d.obligation_ordinal = o.ordinal
JOIN access.main_lifecycle_checkpoint c ON c.partition_no = d.partition_no
WHERE o.route = :route::integer AND o.account_id = :account_id::uuid AND o.partition_no = :route / 16
  AND o.version = :version::integer AND o.at = :at::timestamptz AND o.receipt_id IS NOT NULL
  AND (c.source_epoch, c.revision) >= (d.source_epoch, d.revision)
LIMIT 1 FOR SHARE OF o, d, c;
