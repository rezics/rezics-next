WITH input AS MATERIALIZED (
  SELECT $1::integer home,$2::uuid job,$3::bigint epoch,$4::uuid generation,$5::bigint sequence,
         $6::uuid directory_tx,$7::uuid positive_tx,$8::uuid first_apply_tx,$9::jsonb source_guard,
         $10::text previous_digest,$11::text digest,$12::uuid transaction_id
)
INSERT INTO library.identity_epoch_directory_writer_custody AS saved
  (partition_no,job_id,job_epoch,generation,sequence,directory_transaction_id,positive_ticket_transaction_id,
   first_apply_transaction_id,source_guard,digest,transaction_id)
SELECT i.home,i.job,i.epoch,i.generation,i.sequence,i.directory_tx,i.positive_tx,
       i.first_apply_tx,i.source_guard,i.digest,n.transaction_id
FROM input i
JOIN semantic.identity_epoch_job j ON (j.partition_no,j.job_id,j.epoch)=(i.home,i.job,i.epoch)
  AND j.state='pending' AND j.prearm_phase='claiming' AND j.cancellation_transaction_id IS NULL
JOIN semantic.identity_epoch_control control
  ON (control.partition_no,control.pending_job,control.pending_epoch)=(j.partition_no,j.job_id,j.epoch)
JOIN core.partition own ON own.partition_no=control.partition_no AND own.write_state='active' AND own.moved_to IS NULL
JOIN library.identity_epoch_admitted_directory_positive dir
  ON (dir.partition_no,dir.job_id,dir.job_epoch,dir.transaction_id)=(i.home,i.job,i.epoch,i.directory_tx)
  AND dir.scope_digest=j.scope_digest
  AND dir.proof->>'admissionTransaction'=j.recorded_transaction_id::text
  AND dir.proof->'admissionSeal'->>'transactionId'=j.prearm_transaction_id::text
JOIN semantic.identity_epoch_native_commit directory_commit
  ON (directory_commit.partition_no,directory_commit.transaction_id)=(dir.partition_no,dir.transaction_id)
  AND directory_commit.purpose='library-private-follow-counts' AND directory_commit.xmin=dir.xmin
  AND directory_commit.epoch=own.epoch AND directory_commit.position<=own.position
  AND directory_commit.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN library.identity_epoch_directory_sealed_first_apply first_apply
  ON (first_apply.partition_no,first_apply.job_id,first_apply.job_epoch,first_apply.generation)
    =(i.home,i.job,i.epoch,i.generation)
  AND (first_apply.directory_transaction_id,first_apply.transaction_id)=(i.directory_tx,i.first_apply_tx)
JOIN semantic.identity_epoch_native_commit sealed
  ON (sealed.partition_no,sealed.transaction_id)=(first_apply.partition_no,first_apply.transaction_id)
  AND sealed.purpose='library-private-follow-counts' AND sealed.xmin=first_apply.xmin
  AND sealed.epoch=own.epoch AND sealed.position>directory_commit.position AND sealed.position<=own.position
  AND sealed.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN library.identity_epoch_foreign_consumed_ticket ticket
  ON (ticket.partition_no,ticket.job_id,ticket.job_epoch,ticket.generation,ticket.sequence,ticket.transaction_id)
    =(i.home,i.job,i.epoch,i.generation,i.sequence,i.positive_tx)
JOIN semantic.identity_epoch_native_commit positive
  ON (positive.partition_no,positive.transaction_id)=(ticket.partition_no,ticket.transaction_id)
  AND positive.purpose='library-private-follow-counts' AND positive.xmin=ticket.xmin
  AND positive.epoch=own.epoch AND positive.position<directory_commit.position
  AND positive.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
JOIN semantic.identity_epoch_native_commit n
  ON (n.partition_no,n.transaction_id)=(i.home,i.transaction_id)
  AND n.purpose='library-private-follow-counts' AND n.epoch=own.epoch
  AND n.position>sealed.position AND n.xmin=pg_current_xact_id()::xid
WHERE EXISTS (
  SELECT 1 FROM jsonb_array_elements(dir.proof->'consumed') AS input_end
  WHERE input_end->>'generation'=i.generation::text
    AND (input_end->>'sequence')::bigint=first_apply.sequence
    AND input_end->'native'->>'transactionId'=first_apply.positive_ticket_transaction_id::text
    AND i.sequence<=first_apply.sequence
)
AND i.source_guard->>'partition'=ticket.source_ready->>'partition'
AND i.source_guard->>'epoch'=ticket.source_ready->>'epoch'
AND (i.source_guard->>'position')::bigint>(ticket.source_ready->>'position')::bigint
AND (i.sequence=1 OR EXISTS (
  SELECT 1 FROM library.identity_epoch_directory_writer_custody prior
  JOIN semantic.identity_epoch_native_commit prev
    ON (prev.partition_no,prev.transaction_id)=(prior.partition_no,prior.transaction_id)
    AND prev.xmin=prior.xmin AND prev.purpose='library-private-follow-counts'
    AND prev.epoch=own.epoch AND prev.position<n.position
    AND prev.xmin IS DISTINCT FROM pg_current_xact_id_if_assigned()::xid
  WHERE (prior.partition_no,prior.job_id,prior.job_epoch,prior.generation)=(i.home,i.job,i.epoch,i.generation)
    AND (prior.sequence,prior.directory_transaction_id,prior.first_apply_transaction_id,prior.digest)
      =(i.sequence-1,i.directory_tx,i.first_apply_tx,i.previous_digest)
))
ON CONFLICT (partition_no,job_id,job_epoch,generation) DO UPDATE
SET sequence=excluded.sequence,positive_ticket_transaction_id=excluded.positive_ticket_transaction_id,
    source_guard=excluded.source_guard,digest=excluded.digest,transaction_id=excluded.transaction_id
WHERE (saved.directory_transaction_id,saved.first_apply_transaction_id,saved.sequence+1)
    =(excluded.directory_transaction_id,excluded.first_apply_transaction_id,excluded.sequence)
  AND saved.digest=(SELECT previous_digest FROM input)
RETURNING transaction_id;
