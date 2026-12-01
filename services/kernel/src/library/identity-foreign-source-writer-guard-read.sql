-- unbound: one exact account/source pair, retaining incomplete guards as blocked.
WITH input AS (
 SELECT $1::integer AS route,$2::uuid AS collection,$3::integer AS owner_route,$4::uuid AS owner
)
SELECT (a.identity_writer_guard IS NOT NULL OR c.identity_writer_guard IS NOT NULL) AS present,
       CASE WHEN p.partition_no IS NOT NULL THEN c.identity_writer_guard END AS binding
FROM input i
LEFT JOIN library.native_source_fence a ON (a.route,a.kind,a.owner_id)=(i.owner_route,'account',i.owner)
LEFT JOIN library.native_source_fence c ON (c.route,c.kind,c.owner_id)=(i.route,'collection',i.collection)
LEFT JOIN semantic.identity_epoch_native_commit n
 ON (n.partition_no,n.transaction_id)=(i.route >> 4,(c.identity_writer_guard->>'transactionId')::uuid)
 AND n.purpose='library-private-follow-counts' AND n.xmin=c.xmin AND n.xmin=a.xmin
 AND a.identity_writer_guard=c.identity_writer_guard
 AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
LEFT JOIN core.partition p
 ON p.partition_no=n.partition_no AND p.epoch=n.epoch AND p.position>=n.position
 AND p.write_state='active' AND p.moved_to IS NULL;
