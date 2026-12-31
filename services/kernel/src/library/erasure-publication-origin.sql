-- These three commands always commit two ordered slots. A no-effect receipt
-- observing someone else's position cannot borrow that envelope. Return
-- only addresses even for a response containing a private Collection.
SELECT r.epoch,r.position::text AS position,r.transaction_id AS "transactionId",
       r.payload_state AS receipt,u.payload_state AS updated,v.payload_state AS companion,
       COALESCE(r.response#>>'{locator,collectionId}',r.response#>>'{collection,id}') AS "resultCollection",
       u.subject AS "firstCollection",v.subject AS "secondCollection",
       r.response#>>'{locator,publicationId}' AS "resultPublication",v.data->>'publicationId' AS "eventPublication"
FROM core.receipt r
JOIN editorial.write_basis b USING(partition_no,transaction_id,epoch,position,principal_kind,principal_id)
JOIN core.partition p USING(partition_no,epoch)
JOIN core.outbox u ON (u.partition_no,u.epoch,u.position,u.event_seq)=(r.partition_no,r.epoch,r.position,0)
JOIN core.outbox v ON (v.partition_no,v.epoch,v.position,v.event_seq)=(r.partition_no,r.epoch,r.position,1)
JOIN core.history_seal h ON h.partition_no=r.partition_no
  AND (h.account_route,h.account_id)=(:barrier_route::integer,:barrier_id::uuid)
  AND h.phase IN ('sealed','complete') AND h.barrier_id=h.account_id
JOIN access.erasure e ON (e.route,e.account_id)=(h.account_route,h.account_id)
  AND e.version=1 AND e.at=:barrier_at::text::timestamptz
JOIN access.account a ON (a.route,a.account_id)=(e.route,e.account_id)
  AND a.state='deleted' AND a.authn_fenced
WHERE r.partition_no=:partition_no::integer AND r.principal_kind='account'
  AND r.principal_id=:actor_id::uuid AND r.command_kind=:command_kind::text
  AND r.idempotency_key=:storage_key::text AND r.history_kind_id=:kind_id::integer
  AND r.history_roles=:owner_count::integer AND r.position>0
  AND p.write_state='active' AND p.moved_to IS NULL AND p.position>=r.position
  AND ((b.requested_by IS NULL AND b.principal_id=:principal_id::uuid) OR (
    b.requested_by ~ '^urn:rezics:request:[a-f0-9-]{36}:[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$'
    AND split_part(b.requested_by,':',4)=:principal_id::uuid::text
  ))
  AND u.history_roles=r.history_roles AND v.history_roles=r.history_roles
  AND u.event_count=2 AND v.event_count=2
  AND NOT EXISTS (SELECT FROM core.outbox x WHERE (x.partition_no,x.position)=(r.partition_no,r.position)
                  AND x.event_seq>=2)
  AND u.type='com.rezics.library.collection.updated.v1' AND v.type=:companion_type::text
  AND ((u.payload_state='minimized' AND u.subject IS NULL AND u.data='{}'::jsonb) OR
       (u.payload_state='present' AND u.xmin=b.xmin AND u.subject IS NOT NULL
        AND u.data=jsonb_build_object('collectionId',u.subject)))
  AND ((v.payload_state='minimized' AND v.subject IS NULL AND v.data='{}'::jsonb) OR
       (v.payload_state='present' AND v.xmin=b.xmin AND v.subject IS NOT NULL AND
         CASE WHEN r.history_kind_id=4001 THEN v.data->>'publicationId' IS NOT NULL
                AND v.data=jsonb_build_object('collectionId',v.subject,'publicationId',v.data->>'publicationId')
              ELSE v.data=jsonb_build_object('collectionId',v.subject) END))
  AND ((r.payload_state='minimized' AND r.response='null'::jsonb) OR
       (r.payload_state='present' AND r.xmin=b.xmin AND
         CASE WHEN r.history_kind_id=4002 THEN
           r.response#>>'{collection,curatorAccountId}'=r.principal_id::text
           AND r.response#>>'{collection,id}' IS NOT NULL AND NOT r.response ? 'locator'
           AND r.response#>>'{publication,state}'='complete'
           AND r.response#>>'{publication,generation}' IS NOT NULL
         ELSE r.response#>>'{locator,ownerAccountId}'=r.principal_id::text
           AND r.response#>>'{locator,route}'=:actor_route::integer::text
           AND r.response#>>'{locator,collectionId}' IS NOT NULL
           AND r.response#>>'{locator,publicationId}' IS NOT NULL
           AND (r.history_kind_id<>4001 OR r.response->>'durableInitiator' IS NOT NULL)
         END))
LIMIT 1 FOR SHARE OF r,b,p,u,v,h,e,a;
