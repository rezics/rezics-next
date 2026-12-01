-- unbound: use the captured original guard, never a later replacement or an incomplete pair.
WITH admitted AS MATERIALIZED (
 SELECT 1 FROM access.account a
 WHERE (a.route,a.account_id)=($3,$4) AND (
   (NOT $6::boolean AND a.state='active' AND NOT a.authn_fenced)
   OR ($6 AND a.state='deleted' AND a.authn_fenced AND EXISTS (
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
 FROM library.native_source_fence,admitted
 WHERE (route,kind,owner_id) IN (($1,'collection',$2),($3,'account',$4))
 ORDER BY route,kind,owner_id
 FOR UPDATE OF native_source_fence
), matching AS (
 SELECT count(*)=2 AND bool_and(e.identity_writer_guard IS NOT DISTINCT FROM $5::jsonb AND e.xmin=n.xmin) AS exact
 FROM expected e
 JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=($1::integer >> 4,($5::jsonb->>'transactionId')::uuid)
  AND n.purpose='library-private-follow-counts'
  AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
 JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
  AND p.position>=n.position AND p.write_state='active' AND p.moved_to IS NULL
)
UPDATE library.native_source_fence f SET identity_writer_guard=NULL
FROM expected e,matching m
WHERE (f.route,f.kind,f.owner_id)=(e.route,e.kind,e.owner_id) AND m.exact
RETURNING f.kind;
