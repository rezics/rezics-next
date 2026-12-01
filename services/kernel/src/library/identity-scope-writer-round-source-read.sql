WITH i AS (
  SELECT $1::integer route,$2::uuid collection,$3::uuid round_id,$4::text ticket_digest,$5::uuid withdrawal_tx
)
SELECT n.partition_no AS partition,n.epoch,n.position::text,n.transaction_id::text AS "transactionId"
FROM i
JOIN library.identity_scope_writer_round_release r
  ON (r.route,r.collection_id,r.round_id,r.ticket_digest)=(i.route,i.collection,i.round_id,i.ticket_digest)
 AND r.withdrawal_transaction_id=i.withdrawal_tx
JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=((r.route >> 4),r.transaction_id)
 AND n.purpose='library-private-follow-counts' AND n.xmin=r.xmin
 AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch
 AND own.position>=n.position AND own.write_state='active' AND own.moved_to IS NULL;
