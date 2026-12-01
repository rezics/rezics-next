-- unbound: use the captured original guard, never a later replacement or an incomplete pair.
WITH input AS NOT MATERIALIZED (
 SELECT $1::integer AS collection_route,$2::uuid AS collection_id,$3::integer AS account_route,$4::uuid AS account_id,
        $5::jsonb AS writer_guard,$6::boolean AS erasure
), admitted AS MATERIALIZED (
 SELECT 1 FROM access.account a,input i
 WHERE (a.route,a.account_id)=(i.account_route,i.account_id) AND (
   (NOT i.erasure AND a.state='active' AND NOT a.authn_fenced)
   OR (i.erasure AND a.state='deleted' AND a.authn_fenced AND EXISTS (
     SELECT 1 FROM access.erasure e
     WHERE (e.route,e.account_id,e.version)=(a.route,a.account_id,1)
   ) AND NOT EXISTS (
     SELECT 1 FROM access.erasure_acknowledgement k
     WHERE (k.route,k.account_id,k.participant)=(a.route,a.account_id,'library')
   ))
 )
 FOR SHARE OF a
), expected AS MATERIALIZED (
 SELECT route,kind,owner_id,identity_writer_guard,xmin
 FROM library.native_source_fence,admitted,input i
 WHERE (route,kind,owner_id) IN ((i.collection_route,'collection',i.collection_id),(i.account_route,'account',i.account_id))
 ORDER BY route,kind,owner_id
 FOR UPDATE OF native_source_fence
), matching AS (
 SELECT count(*)=2 AND bool_and(e.identity_writer_guard IS NOT DISTINCT FROM i.writer_guard AND e.xmin=n.xmin) AS exact
 FROM expected e
 CROSS JOIN input i
 JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(i.collection_route >> 4,(i.writer_guard->>'transactionId')::uuid)
  AND n.purpose='library-private-follow-counts'
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
 JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
  AND p.position>=n.position AND p.write_state='active' AND p.moved_to IS NULL
)
UPDATE library.native_source_fence f SET identity_writer_guard=NULL
FROM expected e,matching m
WHERE (f.route,f.kind,f.owner_id)=(e.route,e.kind,e.owner_id) AND m.exact
RETURNING f.kind;
