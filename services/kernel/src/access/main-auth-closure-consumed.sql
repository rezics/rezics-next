SELECT continuation_id AS "continuationId"
FROM access.auth_history_proof
WHERE route = :route::integer AND account_id = :account_id::uuid
  AND phase = 'native-consumed' AND version = :version::integer AND at = :at::text::timestamptz
  AND receipt_id = :receipt_id::uuid AND continuation_id IS NOT NULL
LIMIT 1 FOR SHARE;
