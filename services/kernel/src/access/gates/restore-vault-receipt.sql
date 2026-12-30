-- A single governor, operation and original routed key. A second candidate makes the receipt ambiguous.
SELECT idempotency_key AS "storedKey", request_digest AS "requestDigest",
       transaction_id AS "transactionId", epoch, position
FROM core.receipt
WHERE partition_no = :partition_no AND principal_kind = 'account' AND principal_id = :governor_id::uuid
  AND command_kind = :command_kind AND idempotency_key = ANY(:idempotency_keys::text[])
LIMIT 2;
