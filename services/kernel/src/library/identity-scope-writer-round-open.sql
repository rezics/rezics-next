WITH i AS (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::uuid round_id,$5::uuid generation,$6::bigint sequence,
         $7::text ticket_digest,$8::text source_proof,$9::uuid directory_tx,$10::uuid first_apply_tx,$11::uuid tx
)
INSERT INTO library.identity_scope_writer_round
  (partition_no,job_id,job_epoch,round_id,generation,sequence,ticket_digest,source_proof,
   directory_transaction_id,first_apply_transaction_id,state,transaction_id)
SELECT i.home,i.job,i.epoch,i.round_id,i.generation,i.sequence,i.ticket_digest,i.source_proof,
       i.directory_tx,i.first_apply_tx,'active',i.tx
FROM i JOIN semantic.identity_epoch_native_commit n ON (n.partition_no,n.transaction_id)=(i.home,i.tx)
 AND n.purpose='library-private-follow-counts' AND n.xmin=pg_current_xact_id()::xid
ON CONFLICT DO NOTHING RETURNING round_id;
