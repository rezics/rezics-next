SELECT position::text AS position
FROM core.receipt
WHERE partition_no = :partition_no::integer AND principal_kind = 'account'
  AND principal_id = :principal_id::uuid AND command_kind = :command_kind::text
  AND idempotency_key = :storage_key::text AND history_kind_id = :kind_id::bigint
LIMIT 1 FOR SHARE;
