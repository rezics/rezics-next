WITH i AS (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::uuid round_id,$5::uuid generation,$6::bigint sequence,
         $7::uuid expected,$8::uuid tx
)
UPDATE library.identity_scope_writer_round r
 SET state='withdrawing',transaction_id=i.tx,withdrawal_transaction_id=i.tx
FROM i
JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(i.home,i.tx)
 AND n.purpose='library-private-follow-counts' AND n.xmin=pg_current_xact_id()::xid
JOIN core.partition own ON own.partition_no=n.partition_no AND own.epoch=n.epoch
 AND own.write_state='active' AND own.moved_to IS NULL
WHERE (r.partition_no,r.job_id,r.job_epoch,r.round_id,r.generation,r.sequence)
      =(i.home,i.job,i.epoch,i.round_id,i.generation,i.sequence)
 AND r.state='active' AND r.transaction_id=i.expected
 AND NOT EXISTS (
   SELECT 1 FROM semantic.identity_epoch_step s
   JOIN semantic.identity_epoch_native_commit done ON (done.partition_no,done.transaction_id)=(s.partition_no,s.transaction_id)
    AND done.xmin=s.xmin AND done.purpose=s.step AND done.epoch=s.native_epoch AND done.position=s.native_position
    AND done.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
   WHERE (s.partition_no,s.job_id,s.job_epoch,s.step,s.version,s.state)
        =(i.home,i.job,i.epoch,'library-private-follow-counts',1,'complete')
 )
 AND NOT EXISTS (
   SELECT 1 FROM semantic.identity_epoch_ack a
   WHERE (a.partition_no,a.job_id,a.step)=(i.home,i.job,'library-private-follow-counts')
 )
RETURNING r.round_id;
