-- A checkpoint command has one synchronous receipt and one event, both
-- covered by the same immutable write basis. The live checkpoint may already
-- have moved or disappeared. Never use it to reconstruct an original.
SELECT r.epoch, r.position::text AS position, b.client_id AS "clientId", b.requested_by AS "requestedBy",
       encode(r.request_digest,'hex') AS digest, r.payload_state AS receipt, o.payload_state AS event,
       CASE WHEN r.payload_state='present' AND pg_column_compression(r.response) IS NULL
              AND pg_column_size(r.response)<=2048
            THEN CASE WHEN octet_length(r.response::text)<=4096 THEN r.response::text END END AS body,
       o.data->>'subjectId' AS "subjectId", o.data->>'revision' AS revision
FROM core.receipt r
JOIN editorial.write_basis b USING(partition_no,epoch,position,transaction_id,principal_kind,principal_id)
JOIN core.partition p USING(partition_no,epoch)
JOIN core.outbox o ON (o.partition_no,o.epoch,o.position)=(r.partition_no,r.epoch,r.position)
JOIN core.history_seal h ON h.partition_no=r.partition_no
  AND h.account_route=:barrier_route::integer AND h.account_id=:barrier_id::uuid
  AND h.phase IN ('sealed','complete') AND h.barrier_id=h.account_id
JOIN access.erasure e ON e.route=h.account_route AND e.account_id=h.account_id
  AND e.version=1 AND e.at::text=:barrier_at::text
JOIN access.account a ON a.route=e.route AND a.account_id=e.account_id AND a.state='deleted' AND a.authn_fenced
WHERE r.partition_no=:partition_no::integer AND r.principal_id=:actor_id::uuid AND r.principal_kind='account'
  AND r.command_kind=:command_kind::text AND r.history_kind_id=:kind_id::integer AND r.idempotency_key=:storage_key::text
  AND r.history_roles=:owner_count::integer AND r.position>0
  AND p.write_state='active' AND p.moved_to IS NULL AND p.position>=r.position
  AND o.event_seq=0 AND o.event_count=1 AND o.history_roles=r.history_roles
  AND o.type='com.rezics.library.hosted-reading.changed.v1'
  AND NOT EXISTS (SELECT FROM core.outbox x WHERE x.partition_no=r.partition_no AND x.position=r.position AND x.event_seq>0)
  AND ((r.payload_state='present' AND r.xmin=b.xmin AND o.payload_state='present')
       OR (r.payload_state='minimized' AND r.response='null'::jsonb))
  AND ((o.payload_state='present' AND o.xmin=b.xmin AND o.subject=r.principal_id::text
         AND o.data=jsonb_build_object('subjectId',o.data->>'subjectId','revision',o.data->>'revision'))
       OR (o.payload_state='minimized' AND o.subject IS NULL AND o.data='{}'::jsonb))
  -- There is no downstream checkpoint payload consumer. A new listener
  -- requires its own disposition before this owner can retire either copy.
  AND EXISTS (
    SELECT FROM core.consumer_checkpoint c WHERE c.partition_no=r.partition_no
      AND c.consumer='effects' AND c.epoch=r.epoch AND c.position>=r.position FOR SHARE OF c
  )
  AND NOT EXISTS (
    SELECT FROM core.history_event_consumer c
    WHERE c.partition_no=r.partition_no AND c.position=r.position AND c.event_seq=0
  )
LIMIT 1 FOR SHARE OF r,b,p,o,h,e,a;
