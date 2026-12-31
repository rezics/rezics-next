-- Updated/listing are also emitted by order and metadata commands. Resolve
-- the exact command transaction first. Never choose one of several receipts.
SELECT r.command_kind AS kind,r.idempotency_key AS "storageKey"
FROM editorial.write_basis b
JOIN core.receipt r USING(partition_no,transaction_id)
WHERE b.partition_no=:partition_no::integer AND b.position=:position::text::bigint
LIMIT 2 FOR SHARE OF b,r;
