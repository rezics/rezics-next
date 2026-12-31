-- The vote response also requires the Library import receiver to be gone.
-- Confirm the native codec coordinate and the original count of distinct owners.
SELECT r.history_roles AS owners
FROM core.receipt r
JOIN core.partition p ON p.partition_no=r.partition_no AND p.epoch=r.epoch
  AND p.write_state='active' AND p.position>=r.position
WHERE r.partition_no=:partition_no::integer AND r.principal_kind='account'
  AND r.principal_id=:principal_id::uuid AND r.command_kind=:command_kind::text
  AND r.idempotency_key=:storage_key::text AND r.history_kind_id=:kind_id::integer
  AND r.history_roles=:owner_count::integer
LIMIT 1 FOR SHARE OF r,p;
