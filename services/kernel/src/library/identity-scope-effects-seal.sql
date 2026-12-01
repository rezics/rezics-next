-- Immutable native commit provenance anchors this exact terminal raw frontier, generation and version.
SELECT c.partition_no AS partition,c.epoch,c.position::text,c.transaction_id::text AS "transactionId"
FROM library.identity_scope_seal s
JOIN library.identity_scope_plan p USING(route,collection_id,plan_key)
JOIN library.canonical_source_generation g ON (g.route,g.collection_id,g.generation)=(p.route,p.collection_id,p.generation)
 AND g.source_exhausted AND g.driver='done' AND g.version=p.version
 AND (g.state='working' OR (g.state='complete' AND g.serving_basis IS NOT NULL
   AND g.query_capture_id=p.capture_id AND g.basis->>'identityPlan'=p.plan_key))
JOIN semantic.identity_epoch_native_commit c
 ON c.partition_no=(s.route >> 4) AND c.transaction_id=s.transaction_id AND c.xmin=s.xmin
 AND c.purpose='library-private-follow-counts'
JOIN core.partition o ON o.partition_no=c.partition_no AND o.epoch=c.epoch AND o.position>=c.position
 AND o.write_state='active' AND o.moved_to IS NULL
WHERE s.route=$1 AND s.collection_id=$2 AND s.plan_key=$3 AND s.version=p.version
 AND s.transaction_id=p.seal_transaction_id AND p.state='sealed' AND p.driver='done' AND p.phase='raw'
 AND s.generation=p.generation AND s.frontier=p.frontier AND s.capture_frontier=p.capture_frontier
 AND ((((get_byte(uuid_send(p.job_id),10)*256)+get_byte(uuid_send(p.job_id),11)) >> 4)=(p.route >> 4) OR (
   g.basis->>'identityPlan'=p.plan_key AND p.xmin=s.xmin
   AND p.foreign_readback->>'state'='matched'
   AND p.foreign_readback->'frontier'=p.frontier
 ))
 AND c.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
FOR SHARE OF s,g,c,o;
