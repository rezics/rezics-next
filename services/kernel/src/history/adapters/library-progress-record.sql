-- One native receipt, its exact Website write basis and home, the current proof and one identity exclusion.
-- Never serialize a compressed or oversized response. Even a short jsonb number can expand on output:
-- permit only flat scalar fields and bounded integers before measuring the text sent to Library.
SELECT r.payload_state, r.transaction_id, encode(r.request_digest,'hex') AS request_digest,
       b.client_id, b.requested_by,
       CASE WHEN r.payload_state='minimized' THEN r.response='null'::jsonb ELSE false END AS cleared,
       EXISTS (
         SELECT 1 FROM core.history_receiving_proof h
         WHERE h.partition_no=:partition_no::integer AND h.account_route=:account_route::integer
           AND h.account_id=:account_id::uuid AND h.artifact_type='command-receipt/v1'
           AND h.locator=:locator::bytea AND h.partition_epoch=:epoch::integer
           AND (r.payload_state='present' OR (
             h.barrier_version=:barrier_version::integer AND h.barrier_at=:barrier_at::text
             AND h.role_digest=:role_digest::bytea
           ))
       ) AS proof,
       CASE WHEN :fresh::boolean AND r.payload_state='present' AND pg_column_compression(r.response) IS NULL
                 AND pg_column_size(r.response)<=1024 THEN
         CASE WHEN jsonb_typeof(r.response)='object' THEN
           CASE WHEN NOT EXISTS (
             SELECT 1 FROM jsonb_each(r.response) AS item
             WHERE CASE jsonb_typeof(item.value)
               WHEN 'string' THEN false
               WHEN 'null' THEN false
               WHEN 'number' THEN item.value<'0'::jsonb OR item.value>'2147483647'::jsonb
                                  OR scale(item.value::numeric)<>0
               ELSE true
             END
           ) THEN
             CASE WHEN octet_length(r.response::text)<=2048 THEN r.response::text END
           END
         END
       END AS body
FROM core.receipt r
JOIN editorial.write_basis b ON b.partition_no=r.partition_no AND b.transaction_id=r.transaction_id
  AND b.epoch=r.epoch AND b.position=r.position AND b.principal_kind=r.principal_kind AND b.principal_id=r.principal_id
JOIN core.partition p ON p.partition_no=r.partition_no AND p.epoch=r.epoch AND p.position>=r.position
WHERE r.partition_no=:partition_no::integer AND r.epoch=:epoch::integer AND p.write_state='active' AND r.position>0
  AND r.principal_kind='account' AND r.principal_id=:account_id::uuid AND r.command_kind=:command_kind::text
  AND r.history_kind_id=:command_id::integer AND r.history_roles=1
  AND (NOT :fresh::boolean OR EXISTS (
    SELECT FROM core.outbox o
    WHERE o.partition_no=r.partition_no AND o.epoch=r.epoch AND o.position=r.position AND o.event_seq=0
      AND o.type='com.rezics.library.progress_session.updated.v1' AND o.event_count=1 AND o.history_roles=1
      AND o.payload_state='present' AND o.subject=r.principal_id::text
      AND CASE WHEN pg_column_compression(r.response) IS NULL AND pg_column_size(r.response)<=1024
               THEN o.data=jsonb_build_object('sessionId',r.response->>'id') ELSE false END
    FOR SHARE OF o
  ))
  AND r.idempotency_key=:storage_key::text AND b.requested_by IS NULL
  AND CASE WHEN pg_column_compression(b.client_id) IS NULL AND pg_column_size(b.client_id)<=128
           THEN b.client_id=:website::text ELSE false END
  AND NOT EXISTS (
    SELECT 1 FROM core.agent_identity_history_copy c
    WHERE c.partition_no=:partition_no::integer AND c.artifact_type='command-receipt/v1' AND c.locator=:locator::bytea
  )
LIMIT 1 FOR SHARE OF r,b,p;
