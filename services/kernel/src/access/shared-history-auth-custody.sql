SELECT physical_closure AS "physicalClosure", receiving_closure AS "receivingClosure"
FROM access.auth_receiving_obligation
WHERE route = :route AND account_id = :account_id::uuid
  AND version = :version AND at = :at::text::timestamptz AND custody_revision = :control_revision::text::bigint
  AND physical_closure IS NOT NULL AND receiving_closure IS NOT NULL
LIMIT 1 FOR SHARE;
