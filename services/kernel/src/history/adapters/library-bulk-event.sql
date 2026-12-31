-- Other writers share these event names. A no-effect receipt can also share
-- a position. Resolve the command through the exact basis transaction and
-- expose a second receipt before choosing the kind or accepting the slot.
SELECT r.idempotency_key AS "storageKey", o.event_count AS "eventCount", o.payload_state AS "payloadState",
       ARRAY(
         SELECT CASE WHEN e.epoch=o.epoch AND e.event_count=o.event_count THEN e.type END
         FROM core.outbox e WHERE e.partition_no=o.partition_no AND e.position=o.position
         ORDER BY e.event_seq LIMIT 4 FOR SHARE OF e
       ) AS slots,
       (r.command_kind=:command_kind::text AND r.history_kind_id=:kind_id::integer
         AND r.epoch=b.epoch AND r.position=b.position AND r.principal_kind=b.principal_kind
         AND r.principal_id=b.principal_id AND r.history_roles=o.history_roles
         AND r.payload_state='minimized' AND r.response='null'::jsonb) AS received
FROM core.outbox o
JOIN editorial.write_basis b USING(partition_no,epoch,position)
JOIN core.receipt r USING(partition_no,transaction_id)
JOIN core.partition p ON p.partition_no=o.partition_no AND p.epoch=o.epoch AND p.position>=o.position
  AND p.write_state='active' AND p.moved_to IS NULL
JOIN core.history_seal s ON s.partition_no=o.partition_no AND s.account_route=:barrier_route::integer
  AND s.account_id=:barrier_id::uuid AND s.phase IN ('sealed','complete') AND s.barrier_id=s.account_id
JOIN core.consumer_checkpoint k ON k.partition_no=o.partition_no AND k.consumer='effects'
  AND k.epoch=o.epoch AND k.position>=o.position
WHERE o.partition_no=:partition_no::integer AND o.position=:position::text::bigint AND o.event_seq=:event_seq::integer
  AND o.type=:event_type::text AND o.history_roles=:owner_count::integer
  AND b.principal_kind='account' AND b.principal_id=:actor::uuid
  AND CASE WHEN b.requested_by IS NULL THEN :principal::uuid=b.principal_id
           ELSE b.requested_by ~ ('^urn:rezics:request:'||:principal::uuid::text||
             ':[0-9a-f]{8}-[0-9a-f]{4}-[78][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') END
  AND ((o.payload_state='present' AND o.xmin=b.xmin
        AND o.subject=CASE WHEN :member::boolean THEN o.data->>'collectionId' ELSE b.principal_id::text END)
    OR (o.payload_state='minimized' AND o.subject IS NULL AND o.data='{}'::jsonb))
  -- Fail on a missing, extra, payload-bearing or unfinished delivery. The
  -- largest supported fanout is feed activity plus the member listing.
  AND ARRAY(
    SELECT CASE WHEN c.state='completed' AND c.coordinate_only
                     AND c.workflow_id='fx:'||o.epoch||':'||o.partition_no||':'||o.position||':'||o.event_seq||':'||c.consumer
                THEN c.consumer END
    FROM core.history_event_consumer c
    WHERE c.partition_no=o.partition_no AND c.position=o.position AND c.event_seq=o.event_seq
    ORDER BY c.consumer LIMIT 3 FOR SHARE OF c
  )=:consumers::text[]
LIMIT 2 FOR SHARE OF o,b,r,p,s,k;
