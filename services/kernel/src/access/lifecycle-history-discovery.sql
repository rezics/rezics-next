-- These two receiptless service events each have exactly one native subject.
-- On replay, use the preserved event coordinates, role and command basis.
SELECT e.position::text AS position
FROM editorial.write_basis b
JOIN core.outbox e USING (partition_no, epoch, position)
WHERE b.partition_no = :partition_no::integer AND b.position = :position::bigint
  AND b.principal_kind = 'account' AND b.principal_id = :service_id::uuid
  AND b.client_id = 'internal-access' AND b.requested_by IS NULL
  AND e.event_seq = 0 AND e.event_count = 1 AND e.history_roles = 1
  AND e.type = :event_type::text
  AND NOT EXISTS (
    SELECT FROM core.receipt r WHERE r.partition_no = b.partition_no AND r.transaction_id = b.transaction_id
  )
  AND (
    (e.payload_state = 'minimized' AND e.subject IS NULL AND e.data = '{}'::jsonb)
    OR (e.payload_state = 'present' AND e.subject = :account_id::uuid::text
      AND e.data->>'accountId' = :account_id::uuid::text AND (
        (e.type = 'com.rezics.access.account-updated.v1' AND e.partition_no = :account_route::integer / 16
          AND e.data = jsonb_build_object('accountId', :account_id::uuid::text))
        OR (e.type = 'com.rezics.access.account-discovery-changed.v1'
          AND jsonb_typeof(e.data->'revision') = 'string' AND e.data->>'revision' ~ '^[1-9][0-9]{0,18}$'
          AND jsonb_typeof(e.data->'route') = 'number'
          AND CASE WHEN e.data->>'route' ~ '^[0-9]{1,5}$' THEN (e.data->>'route')::integer / 16 END = e.partition_no
          AND (e.data->>'source' = 'claim' OR (e.data->>'source' = 'account' AND e.data->'route' = to_jsonb(:account_route::integer)))
          AND e.data - ARRAY['route','accountId','source','revision']::text[] = '{}'::jsonb)
      ))
  )
LIMIT 1 FOR SHARE OF b, e;
