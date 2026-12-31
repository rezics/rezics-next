-- receipt.key is the current versioned HMAC storage token, never caller text.
WITH input AS NOT MATERIALIZED (
  SELECT :partition_no::integer AS partition_no, :transaction_id::uuid AS transaction_id,
         NULLIF(:receipt::jsonb, 'null'::jsonb) AS receipt
),
observed AS MATERIALIZED (
  SELECT p.partition_no, p.epoch, p.position
  FROM core.partition AS p CROSS JOIN input
  WHERE p.partition_no = input.partition_no AND p.write_state = 'active'
  FOR SHARE OF p
),
receipt_write AS (
  INSERT INTO core.receipt (
    partition_no, principal_kind, principal_id, command_kind, idempotency_key, request_digest,
    epoch, position, transaction_id, response, history_kind_id, history_roles
  )
  SELECT input.partition_no, input.receipt->'principal'->>'kind',
         (input.receipt->'principal'->>'id')::uuid, input.receipt->>'kind',
         input.receipt->>'key', decode(input.receipt->>'digest', 'base64'), observed.epoch, observed.position,
         input.transaction_id, input.receipt->'response',
         (input.receipt->>'historyKindId')::bigint, (input.receipt->>'historyRoles')::integer
  FROM input CROSS JOIN observed
  WHERE input.receipt IS NOT NULL
  RETURNING partition_no
)
SELECT epoch, position FROM observed;
