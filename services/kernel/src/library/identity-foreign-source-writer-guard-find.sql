-- unbound: only the intact pair shares the committed Source-local writer guard receipt.
SELECT n.partition_no AS partition,n.epoch,n.position::text,n.transaction_id AS "transactionId"
FROM library.native_source_fence c
JOIN library.native_source_fence a ON (a.route,a.kind,a.owner_id)=($3,'account',$4)
 AND a.identity_writer_guard=c.identity_writer_guard AND a.xmin=c.xmin
JOIN semantic.identity_epoch_native_commit n
 ON (n.partition_no,n.transaction_id)=(c.route >> 4,(c.identity_writer_guard->>'transactionId')::uuid)
 AND n.xmin=c.xmin AND n.purpose='library-private-follow-counts'
 AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN core.partition p ON p.partition_no=n.partition_no AND p.epoch=n.epoch
 AND p.position>=n.position AND p.write_state='active' AND p.moved_to IS NULL
WHERE (c.route,c.kind,c.owner_id)=($1,'collection',$2) AND c.identity_writer_guard->>'proof'=$5;
