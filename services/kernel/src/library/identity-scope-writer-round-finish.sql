WITH i AS (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::uuid round_id,$5::uuid generation,$6::bigint sequence,
         $7::uuid expected,$8::jsonb source_release,$9::uuid tx
)
UPDATE library.identity_scope_writer_round r SET state='closed',transaction_id=i.tx,source_release=i.source_release
FROM i JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(i.home,i.tx)
 AND n.purpose='library-private-follow-counts' AND n.xmin=pg_current_xact_id()::xid
WHERE (r.partition_no,r.job_id,r.job_epoch,r.round_id,r.generation,r.sequence)
      =(i.home,i.job,i.epoch,i.round_id,i.generation,i.sequence)
 AND r.state='withdrawing' AND r.transaction_id=i.expected AND r.withdrawal_transaction_id=i.expected
RETURNING r.round_id;
