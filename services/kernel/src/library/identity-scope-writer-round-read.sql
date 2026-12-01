WITH i AS (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::uuid round_id,$5::uuid generation,$6::bigint sequence
)
SELECT r.state,r.ticket_digest AS "ticketDigest",r.source_proof AS "sourceProof",
       n.partition_no AS partition,n.epoch,n.position::text,n.transaction_id::text AS "transactionId"
FROM i
JOIN library.identity_scope_writer_round r
  ON (r.partition_no,r.job_id,r.job_epoch,r.round_id,r.generation,r.sequence)
    =(i.home,i.job,i.epoch,i.round_id,i.generation,i.sequence)
JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(r.partition_no,r.transaction_id)
 AND n.purpose='library-private-follow-counts' AND n.xmin=r.xmin
 AND n.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch
 AND own.position>=n.position AND own.write_state='active' AND own.moved_to IS NULL
WHERE r.state<>'active' OR EXISTS (
  SELECT 1 FROM semantic.identity_epoch_job j
  JOIN semantic.identity_epoch_control c
    ON (c.partition_no,c.pending_job,c.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
  WHERE (j.partition_no,j.job_id,j.epoch)=(i.home,i.job,i.epoch)
    AND j.state='pending' AND j.cancellation_transaction_id IS NULL
);
