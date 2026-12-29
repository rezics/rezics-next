SELECT payload_state FROM core.receipt r
WHERE partition_no=:partition_no::integer AND principal_kind='account' AND principal_id=:account_id::uuid
  AND command_kind=:command_kind::text AND idempotency_key=:storage_key::text AND epoch=:epoch::integer
  AND r.position>0 AND EXISTS (
    SELECT 1 FROM core.partition p WHERE p.partition_no=:partition_no::integer AND p.epoch=r.epoch
      AND p.write_state='active' AND p.position>=r.position
  )
LIMIT 1 FOR UPDATE OF r;
